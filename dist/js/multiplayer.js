import { connectRoomRelay } from './relay.js';
import {
  cleanName, maxRoomSize, RateLimit, roomCode, sanitizeChat, sanitizeInteraction, sanitizePose, sanitizeProfile,
  sanitizeSignal, validId, validRoom
} from './protocol.js';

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

const peerPalette = [0x6debd0, 0xff8f6b, 0x7ad5ff, 0xffca56, 0xc59bff, 0xff7fb3, 0x9be15d, 0x4fd2ff, 0xffa64d, 0xe98bff];

export function peerColor(id) {
  let hash = 2166136261;
  for (const char of String(id || '')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return peerPalette[(hash >>> 0) % peerPalette.length];
}

export const cssColor = value => '#' + value.toString(16).padStart(6, '0');

function nameplate(name, color = 0x8beacb, badge = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const context = canvas.getContext('2d');
  context.font = '700 32px Inter, sans-serif';
  const pillW = Math.max(120, Math.min(360, context.measureText(name).width + 64));
  const pillX = (384 - pillW) / 2;
  const top = 46;
  context.fillStyle = 'rgba(14, 29, 36, .92)';
  context.strokeStyle = cssColor(color);
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect?.(pillX, top, pillW, 56, 16);
  if (!context.roundRect) context.rect(pillX, top, pillW, 56);
  context.fill();
  context.stroke();
  context.fillStyle = cssColor(color);
  context.beginPath();
  context.arc(pillX + 24, top + 28, 8, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#e7fff5';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, 192 + 10, top + 29, pillW - 48);
  if (badge) {
    context.font = '800 26px Inter, sans-serif';
    const it = badge === 'IT', talking = badge === 'LIVE';
    const badgeW = Math.max(64, context.measureText(badge).width + 30);
    context.fillStyle = it ? '#ff4f5e' : talking ? '#19a974' : 'rgba(30, 44, 52, .92)';
    context.beginPath();
    context.roundRect?.(192 - badgeW / 2, 4, badgeW, 36, 11);
    if (!context.roundRect) context.rect(192 - badgeW / 2, 4, badgeW, 36);
    context.fill();
    context.fillStyle = it || talking ? '#fff' : '#cfe0e6';
    context.fillText(badge, 192, 23);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.y = 2.28;
  sprite.scale.set(1.55, .4521, 1);
  sprite.userData.baseScale = [1.55, .4521];
  sprite.renderOrder = 5;
  return sprite;
}

const clampNumber = (value, low, high) => Math.max(low, Math.min(high, value));
const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const round = (value, places) => {
  const factor = 10 ** places;
  return Math.round((Number(value) || 0) * factor) / factor;
};

/*
 * Buffers a remote player's timestamped poses and replays them a short, adaptive delay behind real
 * time. Rendering between two known poses hides network jitter; the delay follows measured jitter so
 * a steady connection stays close to live. When packets are late the track extrapolates along the
 * last velocity for up to 350 ms, and any correction is blended away instead of snapping.
 */
export class PoseTrack {
  constructor() {
    this.buffer = [];
    this.offset = null;
    this.jitter = 0;
    this.interval = 80;
    this.lastSeq = -1;
    this.lastSendT = null;
    this.error = { x: 0, z: 0, yaw: 0 };
    this.current = null;
    this.window = [];
    this.lag = null;
  }

  // How far behind the peer's own clock to play back: fastest recent transit plus a jitter buffer.
  get targetLag() {
    return (this.offset ?? 0) + this.delay;
  }

  get delay() {
    return clampNumber(this.interval * 1.2 + this.jitter * 1.5 + 18, 45, 420);
  }

  push(pose, recvT = performance.now()) {
    if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z)) return false;
    if (Number.isFinite(pose.seq)) {
      // A much smaller sequence number means the peer restarted its counter.
      if (pose.seq <= this.lastSeq && this.lastSeq - pose.seq < 5000) return false;
      this.lastSeq = pose.seq;
    }
    const sendT = Number.isFinite(pose.t) ? pose.t : recvT;
    const before = this.current && this.buffer.length ? this.sample(recvT) : null;
    const sample = recvT - sendT;
    if (this.offset === null || !Number.isFinite(pose.t)) {
      this.offset = sample;
      this.window = [[recvT, sample]];
    } else {
      // The quickest transit seen in the last few seconds approximates the clock difference;
      // anything slower than that is network jitter.
      this.window.push([recvT, sample]);
      while (this.window.length > 2 && recvT - this.window[0][0] > 3000) this.window.shift();
      this.offset = Math.min(...this.window.map(entry => entry[1]));
      this.jitter += (Math.min(400, sample - this.offset) - this.jitter) * .06;
    }
    if (this.lag === null || !Number.isFinite(pose.t)) this.lag = this.targetLag;
    if (this.lastSendT !== null) {
      const gap = sendT - this.lastSendT;
      if (gap > 8 && gap < 220) this.interval += (gap - this.interval) * .12;
    }
    this.lastSendT = sendT;
    const last = this.buffer[this.buffer.length - 1];
    const jump = last ? Math.hypot(pose.x - last.x, pose.z - last.z) : 0;
    if (last && (jump > 45 || sendT <= last.t)) this.buffer.length = 0;
    this.buffer.push({
      t: sendT, x: pose.x, z: pose.z, y: pose.y || 0, yaw: pose.yaw || 0, speed: pose.speed || 0,
      vx: Number.isFinite(pose.vx) ? pose.vx : 0, vz: Number.isFinite(pose.vz) ? pose.vz : 0,
      steer: Number.isFinite(pose.steer) ? pose.steer : 0
    });
    if (this.buffer.length > 40) this.buffer.splice(0, this.buffer.length - 40);
    if (before && jump <= 45) {
      // Carry the visible position across the update, then let the difference decay.
      const after = this.sample(recvT);
      this.error.x += before.x - after.x;
      this.error.z += before.z - after.z;
      this.error.yaw = wrapAngle(this.error.yaw + wrapAngle(before.yaw - after.yaw));
      if (Math.hypot(this.error.x, this.error.z) > 8) this.error.x = this.error.z = 0;
    } else {
      this.error.x = this.error.z = this.error.yaw = 0;
    }
    return true;
  }

  sample(now) {
    const buffer = this.buffer;
    if (!buffer.length) return null;
    const renderT = now - (this.lag ?? this.targetLag);
    const last = buffer[buffer.length - 1];
    if (renderT >= last.t) {
      const ahead = Math.min(renderT - last.t, 350) / 1000;
      const prior = buffer[buffer.length - 2];
      let yawRate = 0;
      if (prior && last.t - prior.t > 1) yawRate = clampNumber(wrapAngle(last.yaw - prior.yaw) / ((last.t - prior.t) / 1000), -3, 3);
      const fade = renderT - last.t > 350 ? 0 : 1;
      return {
        x: last.x + last.vx * ahead, z: last.z + last.vz * ahead, y: last.y,
        yaw: last.yaw + yawRate * ahead * .6, speed: last.speed * fade, steer: last.steer,
        vx: last.vx * fade, vz: last.vz * fade, extrapolated: true
      };
    }
    if (buffer.length === 1) return { ...last, extrapolated: false };
    let index = buffer.length - 2;
    while (index > 0 && buffer[index].t > renderT) index--;
    const a = buffer[index], b = buffer[index + 1];
    if (!b || renderT <= a.t) return { ...a, extrapolated: false };
    // Drop poses that are entirely in the past.
    if (index > 2) buffer.splice(0, index - 1);
    const span = (b.t - a.t) / 1000;
    const u = clampNumber((renderT - a.t) / (b.t - a.t), 0, 1);
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const hermite = (p0, v0, p1, v1) => h00 * p0 + h10 * span * v0 + h01 * p1 + h11 * span * v1;
    const linear = (p0, p1) => p0 + (p1 - p0) * u;
    // Hermite curves use the sent velocity so turns stay round; fall back to linear on bad data.
    const useCurve = span < .6 && Math.hypot(a.vx, a.vz) < 40 && Math.hypot(b.vx, b.vz) < 40;
    return {
      x: useCurve ? hermite(a.x, a.vx, b.x, b.vx) : linear(a.x, b.x),
      z: useCurve ? hermite(a.z, a.vz, b.z, b.vz) : linear(a.z, b.z),
      y: linear(a.y, b.y), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * u, speed: linear(a.speed, b.speed),
      steer: linear(a.steer, b.steer), vx: linear(a.vx, b.vx), vz: linear(a.vz, b.vz), extrapolated: false
    };
  }

  update(now, dt) {
    // Ease the playback clock toward the target instead of jumping: at most 6% faster or slower
    // than real time, which is imperceptible but absorbs changing latency without stutter.
    if (this.lag !== null) {
      const gap = this.targetLag - this.lag;
      const limit = dt * 1000 * .06;
      this.lag = Math.abs(gap) > 600 ? this.targetLag : this.lag + clampNumber(gap, -limit, limit);
    }
    const base = this.sample(now);
    if (!base) return this.current;
    const decay = Math.exp(-dt * 7);
    this.error.x *= decay;
    this.error.z *= decay;
    this.error.yaw *= decay;
    this.current = { ...base, x: base.x + this.error.x, z: base.z + this.error.z, yaw: base.yaw + this.error.yaw };
    return this.current;
  }

  reset() {
    this.buffer.length = 0;
    this.offset = null;
    this.lag = null;
    this.window = [];
    this.current = null;
    this.error = { x: 0, z: 0, yaw: 0 };
  }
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
  const y = hostPose.y || hostPose.elevation || 0;
  if (seat === 'shoulder') {
    return { x: hostPose.x + cos * .17 + sin * .03, z: hostPose.z + sin * .17 - cos * .03, y, yaw: hostPose.yaw, gesture: 'carried-shoulder' };
  }
  if (seat === 'piggyback') {
    return { x: hostPose.x - sin * .21, z: hostPose.z + cos * .21, y, yaw: hostPose.yaw, gesture: 'piggyback' };
  }
  if (seat === 'cycle' || hostPose.mode === 'cycle') {
    return { x: hostPose.x - sin * .52, z: hostPose.z + cos * .52, y, yaw: hostPose.yaw, gesture: 'cycle-pillion' };
  }
  if (seat === 'pillion' || hostPose.mode === 'scooter') {
    return { x: hostPose.x - sin * .56, z: hostPose.z + cos * .56, y, yaw: hostPose.yaw, gesture: 'pillion' };
  }
  return {
    x: hostPose.x + cos * .42 - sin * .08,
    z: hostPose.z + sin * .42 + cos * .08,
    y,
    yaw: hostPose.yaw,
    gesture: 'car-seat'
  };
}

const parseEvent = event => {
  try { return JSON.parse(event.data); } catch { return null; }
};

// A LAN snapshot entry with every field checked; null when the entry is unusable.
function cleanPeer(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.id)) return null;
  return {
    id: raw.id, name: cleanName(raw.name), profile: sanitizeProfile(raw.profile),
    pose: raw.pose ? sanitizePose(raw.pose) : null
  };
}

const discreteKey = pose => [pose.mode, pose.color, pose.emote, pose.riding?.hostId || '', pose.riding?.seat || '', pose.away ? 1 : 0].join('|');

export class Multiplayer {
  constructor(scene, Player, onChange, handlers = {}) {
    this.scene = scene;
    this.Player = Player;
    this.onChange = onChange;
    this.onChat = handlers.onChat || (() => {});
    this.onInteraction = handlers.onInteraction || (() => {});
    this.onSignal = handlers.onSignal || (() => {});
    this.peers = new Map();
    this.session = null;
    this.source = null;
    this.channel = null;
    this.relay = null;
    this.busPeers = new Map();
    this.status = 'offline';
    this.transport = 'lan';
    this.links = 0;
    this.lastSend = -Infinity;
    this.lastProfileSend = -Infinity;
    this.lastPing = -Infinity;
    this.pending = false;
    this.joinAttempt = 0;
    this.serial = 0;
    this.seq = 0;
    this.reconnectTimer = 0;
    this.heartbeat = 0;
    this.profileDirty = false;
    this.forceSend = false;
    this.lastKey = '';
    this.lastPose = null;
    this.motion = { x: null, z: null, vx: 0, vz: 0 };
    this.badges = new Map();
    this.speaking = new Set();
    this.pendingSignals = new Map();
    this.recentEvents = new Set();
    this.limits = new Map();
    this.voicePosts = 0;
    this.onNetworkBack = () => this.relay?.reconnectNow?.();
    this.onVisibility = () => {
      this.forceSend = true;
      if (!document.hidden) {
        this.relay?.reconnectNow?.();
        if (this.session && this.bus) this.sendHello(false);
        this.sendNow();
      } else {
        this.sendHeartbeat(true);
      }
    };
  }

  sendHello(ack = false) {
    if (!this.session || !this.bus) return;
    const msg = {
      type: 'hello',
      id: this.session.id,
      name: this.session.name,
      profile: this.joinMeta?.profile || null
    };
    if (ack) msg.ack = true;
    if (this.lastPose) msg.pose = this.lastPose;
    this.emitBus(msg);
  }

  get bus() {
    return this.transport === 'cloud' || this.transport === 'local';
  }

  emitBus(message, droppable = false) {
    if (this.relay) this.relay.send(message, { droppable });
    if (this.channel) this.channel.postMessage(message);
  }

  startSession() {
    clearInterval(this.heartbeat);
    this.profileDirty = true;
    // Timers keep running in background tabs (about once a second), which keeps an idle player
    // visible to everyone even while their game loop is paused.
    this.heartbeat = setInterval(() => this.sendHeartbeat(false), 1000);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
    globalThis.addEventListener?.('online', this.onNetworkBack);
  }

  sendHeartbeat(force) {
    if (!this.session || !this.lastPose) return;
    const now = performance.now();
    if (!force && now - this.lastSend < 900) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    this.publishPose({ ...this.lastPose, speed: hidden ? 0 : this.lastPose.speed, vx: 0, vz: 0, away: hidden || undefined }, now);
  }

  sendNow() {
    this.lastSend = -Infinity;
  }

  async join(room, name, profile = null, transport = 'lan') {
    if (this.status === 'joining') return;
    this.leave(false);
    this.status = 'joining';
    this.transport = transport;
    this.joinMeta = { room, name, profile };
    this.onChange();
    const attempt = ++this.joinAttempt;
    const code = roomCode(String(room || 'CAMPUS'));
    if (!validRoom(code)) {
      this.status = 'offline';
      this.onChange('Use 2–16 characters for the room code. Letters, numbers and hyphens are accepted.');
      return;
    }
    const playerName = cleanName(name);
    const cleanProfile = sanitizeProfile(profile);
    this.joinMeta = { room: code, name: playerName, profile: cleanProfile };
    if (transport === 'cloud') {
      const id = 'web-' + Math.random().toString(36).slice(2, 10);
      try {
        const relay = await connectRoomRelay(code, id, {
          onMessage: data => this.handleBusMessage(data),
          onLinks: count => {
            if (attempt !== this.joinAttempt) return;
            this.links = count;
            const next = count ? 'online' : 'reconnecting';
            if (next !== this.status && this.session) { this.status = next; this.onChange(); }
          },
          onLinkUp: () => {
            // A relay came (back) up: introduce ourselves on it so peers there see us at once.
            if (attempt !== this.joinAttempt || !this.session) return;
            this.profileDirty = true;
            this.forceSend = true;
            this.sendHello(false);
          }
        });
        if (attempt !== this.joinAttempt) { relay.close(); return; }
        this.relay = relay;
        this.links = relay.links;
        this.session = { id, session: id, room: code, name: playerName, profile: cleanProfile, inviteBase: null };
        this.status = 'online';
        this.startSession();
        this.forceSend = true;
        this.sendHello(false);
        this.onChange();
        return;
      } catch (error) {
        if (attempt !== this.joinAttempt) return;
        this.status = 'offline';
        this.onChange(error.message || 'Unable to reach online room relays. Check your connection or firewall.');
        return;
      }
    }
    if (this.transport === 'local') {
      const id = 'tab-' + Math.random().toString(36).slice(2, 10);
      this.session = { id, session: id, room: code, name: playerName, profile: cleanProfile, inviteBase: null };
      this.channel = new BroadcastChannel('iitj-campus-drive:' + code);
      this.channel.onmessage = ({ data }) => this.handleBusMessage(data);
      this.status = 'online';
      this.startSession();
      this.forceSend = true;
      this.sendHello(false);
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
      this.startSession();
      this.source = new EventSource('multiplayer/events?session=' + encodeURIComponent(session.session));
      this.source.onopen = () => {
        this.status = 'online';
        this.onChange();
      };
      this.source.onerror = () => {
        this.status = 'reconnecting';
        this.onChange();
      };
      this.source.addEventListener('players', event => {
        const players = parseEvent(event);
        if (Array.isArray(players)) this.setPeers(players.slice(0, maxRoomSize).map(cleanPeer).filter(Boolean));
      });
      this.source.addEventListener('chat', event => this.receiveChat(sanitizeChat(parseEvent(event))));
      this.source.addEventListener('interaction', event => this.receiveInteraction(sanitizeInteraction(parseEvent(event))));
      this.source.addEventListener('signal', event => this.receiveSignal(sanitizeSignal(parseEvent(event))));
    } catch (error) {
      if (attempt !== this.joinAttempt) return;
      this.status = 'offline';
      this.onChange(error.message);
    }
  }

  // Per-sender budget for chat and actions, so one player cannot flood everyone's screen.
  allow(senderId, kind) {
    const key = kind + ':' + senderId;
    let limit = this.limits.get(key);
    if (!limit) {
      if (this.limits.size > 128) this.limits.clear();
      limit = kind === 'chat' ? new RateLimit(1, 5) : kind === 'signal' ? new RateLimit(30, 80) : new RateLimit(2, 8);
      this.limits.set(key, limit);
    }
    return limit.take();
  }

  // Messages from relays and other tabs come from anyone who knows the room: every field is checked.
  handleBusMessage(data) {
    if (!this.session || !data || typeof data !== 'object') return;
    if (data.senderId === this.session.id || data.id === this.session.id) return;
    const now = performance.now();
    if (data.type === 'hello' || data.type === 'pose') {
      const id = data.id;
      if (!validId(id)) return;
      const pose = data.pose === undefined || data.pose === null ? null : sanitizePose(data.pose);
      if (data.pose && !pose) return;
      const fresh = !this.busPeers.has(id);
      // Rooms hold at most 16 players; ignore newcomers beyond that rather than spawning avatars.
      if (fresh && this.busPeers.size >= maxRoomSize - 1) return;
      const profile = sanitizeProfile(data.profile);
      const existing = this.busPeers.get(id) || { id, name: 'Explorer', profile: null, pose: null };
      const prevName = existing.name;
      if (typeof data.name === 'string') existing.name = cleanName(data.name);
      const nameChanged = !fresh && existing.name !== prevName;
      if (profile) existing.profile = profile;
      if (pose) existing.pose = pose;
      existing.seen = now;
      this.busPeers.set(id, existing);
      if (fresh) this.setPeers([...this.busPeers.values()]);
      else {
        const state = this.peers.get(id);
        if (state) state.peer = existing;
        if (nameChanged) this.onChange();
      }
      const queued = this.pendingSignals.get(id);
      if (queued) {
        this.pendingSignals.delete(id);
        for (const item of queued) {
          if (now - item.at < 10_000 && this.allow(item.sig.fromId, 'signal')) {
            item.sig.fromName = existing.name;
            this.receiveSignal(item.sig);
          }
        }
      }
      if (pose) this.peers.get(id)?.track.push(pose, now);
      if (data.type === 'hello' && !data.ack) {
        this.profileDirty = true;
        this.forceSend = true;
        this.sendHello(true);
      }
    } else if (data.type === 'leave') {
      if (!validId(data.id) || !this.busPeers.delete(data.id)) return;
      this.setPeers([...this.busPeers.values()]);
    } else if (data.type === 'chat') {
      const payload = sanitizeChat(data.payload);
      // The payload must name the same sender as the envelope, and that sender must be in the room.
      if (!payload || payload.senderId !== data.senderId || !this.busPeers.has(payload.senderId)) return;
      if (!this.allow(payload.senderId, 'chat')) return;
      payload.senderName = this.busPeers.get(payload.senderId).name;
      this.receiveChat(payload);
    } else if (data.type === 'interaction') {
      const payload = sanitizeInteraction(data.payload);
      if (!payload || payload.fromId !== data.senderId || !this.busPeers.has(payload.fromId)) return;
      if (!this.allow(payload.fromId, 'action')) return;
      payload.fromName = this.busPeers.get(payload.fromId).name;
      payload.targetName = payload.targetId === this.session.id ? this.session.name
        : this.busPeers.get(payload.targetId)?.name || '';
      this.receiveInteraction(payload);
    } else if (data.type === 'signal') {
      const clean = sanitizeSignal({ ...data.payload, fromId: data.senderId, fromName: this.busPeers.get(data.senderId)?.name || 'Explorer' });
      if (!clean) return;
      if (clean.toId !== 'all' && clean.toId !== this.session.id) return;
      if (!this.busPeers.has(clean.fromId)) {
        const list = this.pendingSignals.get(clean.fromId) || [];
        list.push({ sig: clean, at: now });
        if (list.length > 32) {
          const dropIdx = list.findIndex(item => item.sig.kind !== 'voice-offer' && item.sig.kind !== 'voice-answer');
          list.splice(dropIdx >= 0 ? dropIdx : 0, 1);
        }
        this.pendingSignals.set(clean.fromId, list);
        return;
      }
      if (!this.allow(clean.fromId, 'signal')) return;
      this.receiveSignal(clean);
    } else if (data.type === 'ping' && validId(data.from) && Number.isFinite(data.t)) {
      if (!this.busPeers.has(data.from) || !this.allow(data.from, 'ping')) return;
      this.emitBus({ type: 'pong', from: this.session.id, to: data.from, t: data.t }, true);
    } else if (data.type === 'pong' && data.to === this.session.id && Number.isFinite(data.t)) {
      const state = this.peers.get(data.from);
      const rtt = now - data.t;
      if (state && rtt >= 0 && rtt < 10_000) state.rtt = state.rtt == null ? rtt : state.rtt + (rtt - state.rtt) * .3;
    }
  }

  receiveChat(message) {
    if (!message || this.isRepeat('c:' + message.id)) return;
    const state = this.peers.get(message.senderId);
    if (state?.avatar) {
      disposeSprite(state.bubble);
      state.bubble = createBubbleSprite(message.text);
      state.bubbleUntil = performance.now() + 5500;
      state.avatar.root.add(state.bubble);
    }
    this.onChat(message);
  }

  receiveInteraction(payload) {
    if (!payload || this.isRepeat('i:' + payload.id)) return;
    this.onInteraction(payload);
  }

  receiveSignal(signal) {
    if (!signal || !this.session) return;
    this.onSignal(signal);
  }

  async sendSignal(toId, kind, payload) {
    if (!this.session) return false;
    const msg = sanitizeSignal({ fromId: this.session.id, fromName: this.session.name, toId, kind, payload });
    if (!msg) return false;
    if (this.bus) {
      this.emitBus(
        { type: 'signal', senderId: this.session.id, payload: { toId: msg.toId, kind: msg.kind, payload: msg.payload } },
        msg.kind === 'voice-pcm'
      );
      return true;
    }
    const body = { session: this.session.session, toId: msg.toId, kind: msg.kind, payload: msg.payload };
    if (msg.kind !== 'voice-pcm') { await post('signal', body); return true; }
    // Late speech is useless: on a stalled link, skip frames rather than queueing them.
    if (this.voicePosts >= 6) return false;
    this.voicePosts += 1;
    try { await post('signal', body); } finally { this.voicePosts -= 1; }
    return true;
  }

  isRepeat(key) {
    if (this.recentEvents.has(key)) return true;
    this.recentEvents.add(key);
    if (this.recentEvents.size > 300) this.recentEvents.delete(this.recentEvents.values().next().value);
    return false;
  }

  async sendChat(text) {
    const clean = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 160);
    if (!this.session || !clean) return false;
    const payload = {
      id: 'm-' + this.session.id + '-' + Date.now().toString(36), senderId: this.session.id,
      senderName: this.session.name, text: clean, ts: Date.now()
    };
    if (this.bus) {
      this.emitBus({ type: 'chat', senderId: this.session.id, payload });
      this.receiveChat(payload);
      return true;
    }
    await post('chat', { session: this.session.session, text: clean });
    return true;
  }

  async sendInteraction(targetId, kind, label = '') {
    if (!this.session) return false;
    if (this.bus) {
      const target = targetId === 'all' ? null : this.peers.get(targetId)?.peer;
      const payload = {
        id: 'i-' + this.session.id + '-' + (++this.serial).toString(36) + Date.now().toString(36), kind,
        fromId: this.session.id, fromName: this.session.name,
        targetId, targetName: target?.name || '', label: String(label).slice(0, 48), ts: Date.now()
      };
      this.emitBus({ type: 'interaction', senderId: this.session.id, payload });
      this.receiveInteraction(payload);
      return true;
    }
    await post('interact', { session: this.session.session, targetId, kind, label });
    return true;
  }

  setPeers(players) {
    if (!this.session) return;
    let changed = false;
    const visible = new Set();
    const now = performance.now();
    for (const peer of players) {
      if (peer.id === this.session.id) continue;
      visible.add(peer.id);
      let state = this.peers.get(peer.id);
      if (!state) {
        state = {
          peer, avatar: null, label: null, labelKey: '', bubble: null, bubbleUntil: 0,
          track: new PoseTrack(), display: null, color: peerColor(peer.id), rtt: null
        };
        this.peers.set(peer.id, state);
        changed = true;
      } else {
        if (state.peer.name !== peer.name) changed = true;
        state.peer = peer;
      }
      // LAN snapshots repeat the latest pose; the track ignores sequence numbers it has seen.
      if (!this.bus && peer.pose) state.track.push(peer.pose, now);
    }
    for (const [id, state] of this.peers) {
      if (visible.has(id)) continue;
      this.destroyAvatar(state);
      this.peers.delete(id);
      changed = true;
    }
    if (changed) this.onChange();
  }

  setBadge(id, text) {
    if (text) this.badges.set(id, text);
    else this.badges.delete(id);
  }

  setSpeaking(id, talking) {
    if (talking) this.speaking.add(id);
    else this.speaking.delete(id);
  }

  destroyAvatar(state) {
    if (!state.avatar) return;
    disposeSprite(state.label);
    disposeSprite(state.bubble);
    state.avatar.destroy();
    state.avatar = state.label = state.bubble = null;
    state.labelKey = '';
  }

  // The best-known position of a peer: the smoothed pose being rendered, else the last one received.
  poseOf(state) {
    return state.display || state.peer.pose;
  }

  nearestPeer(player, maximum = 6.2) {
    let closest = null;
    let range = maximum;
    for (const state of this.peers.values()) {
      const pose = this.poseOf(state);
      if (!pose) continue;
      const d = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (d < range) {
        range = d;
        closest = { peer: state.peer, pose, distance: d };
      }
    }
    return closest;
  }

  trackMotion(player, dt) {
    const motion = this.motion;
    if (motion.x === null || dt <= 0) {
      motion.x = player.x;
      motion.z = player.z;
      return;
    }
    const dx = player.x - motion.x, dz = player.z - motion.z;
    motion.x = player.x;
    motion.z = player.z;
    if (Math.hypot(dx, dz) > 25) { motion.vx = motion.vz = 0; return; }
    const blend = 1 - Math.exp(-dt * 16);
    motion.vx += (dx / dt - motion.vx) * blend;
    motion.vz += (dz / dt - motion.vz) * blend;
  }

  tick(time, dt, player, riding = null) {
    if (!this.session) return;
    if (this.bus) {
      let pruned = false;
      for (const [id, peer] of this.busPeers) {
        const expiry = peer.pose?.away ? 180_000 : this.transport === 'cloud' ? 25_000 : 12_000;
        if (time - peer.seen > expiry) { this.busPeers.delete(id); pruned = true; }
      }
      if (pruned) this.setPeers([...this.busPeers.values()]);
      if (time - this.lastPing > 2500) {
        this.lastPing = time;
        this.emitBus({ type: 'ping', from: this.session.id, t: Math.round(time) }, true);
      }
    }
    for (const state of this.peers.values()) {
      state.display = state.track.update(time, dt) || state.peer.pose;
      if (state.display && state.peer.pose) {
        state.display.mode = state.peer.pose.mode;
        state.display.away = !!state.peer.pose.away;
      }
    }
    const syncPeer = (state, isPassenger) => {
      const { peer } = state;
      if (!peer.pose || !state.display) return;
      const ridingPeer = !!peer.pose.riding?.hostId;
      if (ridingPeer !== isPassenger) return;
      let pose = { ...peer.pose, ...state.display, mode: peer.pose.mode };
      let gesture = null;
      let roll = 0;
      if (ridingPeer) {
        const hostId = pose.riding.hostId;
        const hostState = hostId === this.session.id ? null : this.peers.get(hostId);
        const rawHost = hostId === this.session.id ? player : hostState?.peer?.pose;
        const carrySeat = pose.riding.seat === 'shoulder' || pose.riding.seat === 'piggyback';
        const validHost = rawHost && (carrySeat ? rawHost.mode === 'walk' : ['cycle', 'scooter', 'car'].includes(rawHost.mode));
        if (validHost) {
          const hostRef = hostState?.avatar
            ? { x: hostState.avatar.x, z: hostState.avatar.z, y: hostState.avatar.elevation || 0, yaw: hostState.avatar.yaw, mode: rawHost.mode }
            : rawHost;
          const seat = seatOffset(hostRef, pose.riding.seat);
          pose = { ...pose, x: seat.x, y: seat.y || 0, z: seat.z, yaw: seat.yaw, mode: 'walk', speed: 0, vx: 0, vz: 0, steer: 0 };
          state.display = { ...state.display, x: seat.x, z: seat.z };
          gesture = seat.gesture;
          if (rawHost.mode === 'cycle' || rawHost.mode === 'scooter') {
            const hostObj = hostId === this.session.id ? player : hostState?.avatar;
            roll = hostObj?.assets?.[rawHost.mode]?.body?.rotation?.z || 0;
          }
        }
      } else if (pose.mode === 'walk') {
        let carrySeat = riding?.hostId === peer.id ? riding.seat : '';
        if (carrySeat !== 'shoulder' && carrySeat !== 'piggyback') {
          carrySeat = '';
          for (const other of this.peers.values()) {
            const r = other.peer?.pose?.riding;
            if (r?.hostId === peer.id && (r.seat === 'shoulder' || r.seat === 'piggyback')) { carrySeat = r.seat; break; }
          }
        }
        if (carrySeat) gesture = carrySeat === 'piggyback' ? 'carry-back' : 'carry-host';
      }
      const distance = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (distance > 1200) {
        if (state.avatar) state.avatar.root.visible = false;
        return;
      }
      const profile = peer.profile || pose.profile;
      if (!state.avatar) {
        state.avatar = new this.Player(this.scene, pose, profile || {});
      } else if (profile) {
        state.avatar.setProfile(profile);
      }
      const talking = this.speaking.has(peer.id);
      const badge = talking ? 'LIVE' : (this.badges.get(peer.id) || (peer.pose.away ? 'away' : ''));
      const labelKey = peer.name + '|' + badge;
      if (state.labelKey !== labelKey) {
        disposeSprite(state.label);
        state.label = nameplate(peer.name, state.color, badge);
        state.labelKey = labelKey;
        state.avatar.root.add(state.label);
      }
      // Keep distant names readable without making close ones huge.
      const grow = clampNumber(distance / 22, 1, 4.2);
      const [bw, bh] = state.label.userData.baseScale;
      state.label.scale.set(bw * grow, bh * grow, 1);
      state.label.position.y = 2.28 + (grow - 1) * .32 + (pose.mode === 'car' ? .25 : 0);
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

    this.trackMotion(player, dt);
    if (player.profile && player.profile !== this.currentProfile) {
      if (this.currentProfile) this.profileDirty = true;
      this.currentProfile = player.profile;
      if (this.joinMeta) this.joinMeta.profile = player.profile;
    }
    const yaw = wrapAngle(player.yaw);
    const moving = Math.abs(player.speed) > .05 || Math.hypot(this.motion.vx, this.motion.vz) > .05;
    // Clamp to the ranges every receiver accepts (see protocol.js), so a burst of speed or a
    // teleport never gets a real pose rejected.
    const limit = (value, max, places) => round(clampNumber(Number(value) || 0, -max, max), places);
    const pose = {
      x: limit(player.x, 2400, 2), y: player.elevation ? round(clampNumber(player.elevation, -1, 20), 2) : 0,
      z: limit(player.z, 2400, 2), yaw: round(yaw, 3), speed: limit(player.speed, 30, 2),
      vx: riding ? 0 : limit(this.motion.vx, 60, 2), vz: riding ? 0 : limit(this.motion.vz, 60, 2),
      steer: player.mode === 'walk' ? 0 : limit(player.steer, 1.5, 2),
      mode: player.mode, emote: player.emote || 'none', riding: riding || null
    };
    if (Number.isInteger(player.color) && player.color >= 0 && player.color <= 0xffffff) pose.color = player.color;
    if (player.vehicleId && player.mode !== 'walk') pose.vid = player.vehicleId;
    this.lastPose = pose;
    const key = discreteKey(pose);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.forceSend = true;
    }
    // Moving players send ~15 times a second; idle ones a few times a second. Discrete changes
    // (mode, emote, ride) go out immediately so actions feel instant on the other screen.
    const interval = moving ? 66 : 350;
    if (this.pending || (!this.forceSend && time - this.lastSend < interval)) return;
    this.publishPose(pose, time);
  }

  publishPose(source, time) {
    if (!this.session || this.pending) return;
    this.lastSend = time;
    this.forceSend = false;
    const pose = { ...source, seq: ++this.seq, t: Math.round(time) };
    if (pose.away === undefined) delete pose.away;
    const refreshProfile = this.transport === 'cloud' && time - this.lastProfileSend > 4000;
    if (this.profileDirty || this.transport === 'local' || refreshProfile) {
      pose.profile = this.joinMeta?.profile || null;
      if (!pose.profile) delete pose.profile;
      this.profileDirty = false;
      this.lastProfileSend = time;
    }
    if (this.bus) {
      this.emitBus({
        type: 'pose', id: this.session.id, name: this.session.name, profile: pose.profile, pose
      }, !pose.profile);
      return;
    }
    this.pending = true;
    const session = this.session.session;
    const serial = this.joinAttempt;
    post('pose', { session, pose }).catch(error => {
      if (error.status === 404 && this.session?.session === session) {
        const { room, name, profile } = this.joinMeta;
        this.join(room, name, profile, this.transport);
      }
    }).finally(() => {
      if (serial === this.joinAttempt) this.pending = false;
    });
  }

  setProfile(profile) {
    if (!this.joinMeta) return;
    this.joinMeta.profile = profile;
    if (this.session) this.session.profile = profile;
    this.profileDirty = true;
    this.forceSend = true;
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
    clearInterval(this.heartbeat);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    globalThis.removeEventListener?.('online', this.onNetworkBack);
    this.status = 'offline';
    this.source?.close();
    this.source = null;
    if (this.session && (this.relay || this.channel)) {
      this.emitBus({ type: 'leave', id: this.session.id });
    }
    this.relay?.close();
    this.relay = null;
    this.links = 0;
    this.channel?.close();
    this.channel = null;
    this.busPeers.clear();
    const session = this.session?.session;
    const transport = this.transport;
    this.session = null;
    this.pending = false;
    this.lastPose = null;
    this.lastKey = '';
    this.currentProfile = null;
    this.motion = { x: null, z: null, vx: 0, vz: 0 };
    this.badges.clear();
    this.speaking.clear();
    this.pendingSignals.clear();
    for (const state of this.peers.values()) this.destroyAvatar(state);
    this.peers.clear();
    if (session && transport === 'lan') post('leave', { session }, true).catch(() => {});
    if (notify) this.onChange();
  }
}
