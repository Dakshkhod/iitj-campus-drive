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
  const T = globalThis.THREE;
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  context.fillStyle = '#202e2bef';
  context.fillRect(0, 0, 384, 80);
  context.strokeStyle = '#8beacb';
  context.lineWidth = 4;
  context.strokeRect(2, 2, 380, 76);
  context.fillStyle = '#dafff1';
  context.font = '600 35px Inter, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, 192, 41, 356);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.y = 3.0;
  sprite.scale.set(4.15, .86, 1);
  return sprite;
}

export class Multiplayer {
  constructor(scene, Player, onChange) {
    this.scene = scene;
    this.Player = Player;
    this.onChange = onChange;
    this.peers = new Map();
    this.session = null;
    this.source = null;
    this.status = 'offline';
    this.lastSend = -Infinity;
    this.pending = false;
    this.joinAttempt = 0;
    this.serial = 0;
  }

  async join(room, name) {
    if (this.status === 'joining') return;
    this.leave(false);
    this.status = 'joining';
    this.profile = { room, name };
    this.onChange();
    const attempt = ++this.joinAttempt;
    try {
      const session = await post('join', this.profile);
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
    } catch (error) {
      if (attempt !== this.joinAttempt) return;
      this.status = 'offline';
      this.onChange(error.message);
    }
  }

  setPeers(players) {
    if (!this.session) return;
    let changed = false;
    const visible = new Set();
    for (const peer of players) {
      if (peer.id === this.session.id) continue;
      visible.add(peer.id);
      if (!this.peers.has(peer.id)) {
        this.peers.set(peer.id, { peer, avatar: null, label: null });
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
    state.label.material.map.dispose();
    state.label.material.dispose();
    state.label.removeFromParent();
    state.avatar.destroy();
    state.avatar = state.label = null;
  }

  tick(time, dt, player) {
    if (!this.session) return;
    for (const state of this.peers.values()) {
      const { peer } = state;
      if (!peer.pose) continue;
      const distance = Math.hypot(peer.pose.x - player.x, peer.pose.z - player.z);
      if (distance > 325) {
        if (state.avatar) state.avatar.root.visible = false;
        continue;
      }
      if (!state.avatar) {
        state.avatar = new this.Player(this.scene, peer.pose);
        state.label = nameplate(peer.name);
        state.avatar.root.add(state.label);
      }
      state.avatar.root.visible = true;
      state.avatar.followPose(peer.pose, dt);
    }
    if (this.pending || time - this.lastSend < 90) return;
    this.lastSend = time;
    this.pending = true;
    const session = this.session.session;
    const serial = this.serial;
    const yaw = Math.atan2(Math.sin(player.yaw), Math.cos(player.yaw));
    const pose = { x: player.x, z: player.z, yaw, speed: player.speed, mode: player.mode, color: player.color };
    post('pose', { session, pose }).catch(error => {
      if (error.status === 404 && this.session?.session === session) {
        const { room, name } = this.profile;
        this.join(room, name);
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
    this.status = 'offline';
    this.source?.close();
    this.source = null;
    const session = this.session?.session;
    this.session = null;
    this.pending = false;
    for (const state of this.peers.values()) this.destroyAvatar(state);
    this.peers.clear();
    if (session) post('leave', { session }, true).catch(() => {});
    if (notify) this.onChange();
  }
}