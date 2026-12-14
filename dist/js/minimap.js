const palette = {
  background: '#0f2633', campus: '#2b4446', grass: '#37624e', pitch: '#5b8e5d',
  building: '#dfad7c', buildingEdge: '#9b6f49', road: '#b8cbd1', roadCase: '#5f7882', path: '#8ca7a8',
  accent: '#ffcb55', stamp: '#ffd6a6', player: '#fff4b2', water: '#3f7f9a'
};

const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const ease = u => u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;

function ringsPath(rings, path = new Path2D()) {
  for (const ring of rings) {
    if (!ring.length) continue;
    path.moveTo(ring[0][0], ring[0][1]);
    for (let i = 1; i < ring.length; i++) path.lineTo(ring[i][0], ring[i][1]);
    path.closePath();
  }
  return path;
}

function linePath(points, path = new Path2D()) {
  if (!points.length) return path;
  path.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) path.lineTo(points[i][0], points[i][1]);
  return path;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function arrow(ctx, x, y, angle, size, fill, stroke, lineWidth) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * .68, size * .72);
  ctx.lineTo(0, size * .42);
  ctx.lineTo(-size * .68, size * .72);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

/*
 * Campus map renderer. Geometry is kept as world-space Path2D objects and drawn through a canvas
 * transform, so it stays sharp at every zoom level. The full map is a pannable, zoomable view in the
 * style of open-world game maps; the minimap is a rotating radar that follows the camera heading.
 */
export class CampusMap {
  constructor(campus, mini, full, places = []) {
    this.campus = campus;
    this.mini = mini;
    this.full = full;
    this.places = places;
    const [xmin, zmin, xmax, zmax] = campus.bounds;
    this.x0 = xmin - 100;
    this.z0 = zmin - 105;
    this.width = xmax - xmin + 200;
    this.height = zmax - zmin + 210;
    this.buildPaths();
    this.view = null;
    this.anim = null;
    this.miniSpan = 240;
    this.hover = null;
    this.handlers = {};
    this.provider = null;
    this.frameRequest = 0;
    this.fullTransform = null;
  }

  buildPaths() {
    const { campus } = this;
    this.paths = {
      campus: new Path2D(), grass: new Path2D(), pitch: new Path2D(), buildings: new Path2D(),
      berms: new Path2D(), courts: new Path2D(), skate: new Path2D()
    };
    for (const { rings } of campus.boundaries) ringsPath(rings, this.paths.campus);
    for (const { rings, props } of campus.greens) ringsPath(rings, props.g === 'pitch' ? this.paths.pitch : this.paths.grass);
    for (const { rings, props } of campus.areas) {
      if (props.sport === 'skateboard') ringsPath(rings, this.paths.skate);
      else if (/Tennis|Basketball|Volleyball/.test(props.name || '')) ringsPath(rings, this.paths.courts);
    }
    for (const { rings } of campus.buildings) ringsPath(rings, this.paths.buildings);
    for (const { rings } of campus.berms) ringsPath(rings, this.paths.berms);
    // Roads are grouped by drawn width so each group is a single stroke call.
    const groups = new Map();
    for (const road of campus.roads) {
      const width = road.path ? 0 : Math.max(4.4, Math.round(road.width * .72 * 2) / 2);
      const key = (road.path ? 'p' : 'r') + width;
      if (!groups.has(key)) groups.set(key, { path: road.path, width, shape: new Path2D() });
      linePath(road.points, groups.get(key).shape);
    }
    this.roadGroups = [...groups.values()].sort((a, b) => Number(b.path) - Number(a.path));
  }

  fit(canvas) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return false;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return true;
  }

  // ---- Full map view state ----

  limits() {
    const canvas = this.full;
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);
    const fitScale = Math.min(canvas.width / this.width, canvas.height / this.height);
    return { min: fitScale * .85, max: 10 * ratio, fit: fitScale, ratio };
  }

  resetView(x, z, keepZoom = true) {
    if (!this.fit(this.full)) return;
    const { min, max, ratio } = this.limits();
    const scale = clamp(keepZoom && this.view ? this.view.scale : 1.35 * ratio, min, max);
    this.view = { scale, cx: x, cz: z };
    this.anim = null;
    this.clampView();
  }

  clampView() {
    const v = this.view;
    if (!v) return;
    const { min, max } = this.limits();
    v.scale = clamp(v.scale, min, max);
    const halfW = this.full.width / 2 / v.scale, halfH = this.full.height / 2 / v.scale;
    const pad = 60;
    const loX = this.x0 - pad + Math.min(halfW, this.width / 2 + pad), hiX = this.x0 + this.width + pad - Math.min(halfW, this.width / 2 + pad);
    const loZ = this.z0 - pad + Math.min(halfH, this.height / 2 + pad), hiZ = this.z0 + this.height + pad - Math.min(halfH, this.height / 2 + pad);
    v.cx = loX > hiX ? this.x0 + this.width / 2 : clamp(v.cx, loX, hiX);
    v.cz = loZ > hiZ ? this.z0 + this.height / 2 : clamp(v.cz, loZ, hiZ);
  }

  flyTo(x, z, scale = this.view?.scale, duration = 520) {
    if (!this.view) this.resetView(x, z);
    const { min, max } = this.limits();
    this.anim = {
      from: { ...this.view }, to: { cx: x, cz: z, scale: clamp(scale, min, max) },
      start: performance.now(), duration
    };
    this.requestDraw();
  }

  zoomBy(factor, sx = this.full.width / 2, sy = this.full.height / 2, animate = false) {
    if (!this.view) return;
    const v = this.view;
    const { min, max } = this.limits();
    const next = clamp(v.scale * factor, min, max);
    const wx = v.cx + (sx - this.full.width / 2) / v.scale;
    const wz = v.cz + (sy - this.full.height / 2) / v.scale;
    const cx = wx - (sx - this.full.width / 2) / next;
    const cz = wz - (sy - this.full.height / 2) / next;
    if (animate) this.flyTo(cx, cz, next, 260);
    else {
      this.anim = null;
      Object.assign(v, { scale: next, cx, cz });
      this.clampView();
      this.requestDraw();
    }
  }

  panBy(dx, dy) {
    if (!this.view) return;
    this.anim = null;
    this.view.cx -= dx / this.view.scale;
    this.view.cz -= dy / this.view.scale;
    this.clampView();
    this.requestDraw();
  }

  fitAll() {
    this.flyTo(this.x0 + this.width / 2, this.z0 + this.height / 2, this.limits().fit * .97, 560);
  }

  stepAnimation(now) {
    if (!this.anim) return false;
    const { from, to, start, duration } = this.anim;
    const u = clamp((now - start) / duration, 0, 1);
    const k = ease(u);
    // Interpolate zoom in log space so it feels even at every level.
    this.view.scale = Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * k);
    this.view.cx = from.cx + (to.cx - from.cx) * k;
    this.view.cz = from.cz + (to.cz - from.cz) * k;
    this.clampView();
    if (u >= 1) this.anim = null;
    return !!this.anim;
  }

  requestDraw() {
    if (this.frameRequest || !this.provider) return;
    this.frameRequest = requestAnimationFrame(now => {
      this.frameRequest = 0;
      const state = this.provider();
      if (!state) return;
      const more = this.stepAnimation(now);
      this.render(this.full, state);
      if (more) this.requestDraw();
    });
  }

  screenToWorld(clientX, clientY) {
    const rect = this.full.getBoundingClientRect();
    const sx = (clientX - rect.left) * this.full.width / rect.width;
    const sy = (clientY - rect.top) * this.full.height / rect.height;
    const v = this.view;
    return { x: v.cx + (sx - this.full.width / 2) / v.scale, z: v.cz + (sy - this.full.height / 2) / v.scale, sx, sy };
  }

  worldToScreen(x, z) {
    const v = this.view;
    return [this.full.width / 2 + (x - v.cx) * v.scale, this.full.height / 2 + (z - v.cz) * v.scale];
  }

  // Finds what sits under a point on the full map: a player, a ping, a named place, else open ground.
  hitTest(clientX, clientY, state) {
    if (!this.view) return null;
    const point = this.screenToWorld(clientX, clientY);
    const ratio = this.full.width / Math.max(1, this.full.clientWidth);
    const near = (x, z, radius) => {
      const [px, py] = this.worldToScreen(x, z);
      return Math.hypot(px - point.sx, py - point.sy) <= radius * ratio;
    };
    for (const peer of state?.peers || []) {
      if (peer.pose && near(peer.pose.x, peer.pose.z, 15)) return { kind: 'peer', id: peer.id, name: peer.name, x: peer.pose.x, z: peer.pose.z };
    }
    if (state?.player && near(state.player.x, state.player.z, 12)) return { kind: 'self', name: 'You', x: state.player.x, z: state.player.z };
    for (const ping of state?.pings || []) {
      if (near(ping.x, ping.z, 14)) return { kind: 'ping', id: ping.id, name: ping.name, x: ping.x, z: ping.z, from: ping.fromName };
    }
    let best = null, bestD = Infinity;
    for (const place of this.places) {
      if (!this.labelVisible(place)) continue;
      const [px, py] = this.worldToScreen(place.x, place.z);
      const d = Math.hypot(px - point.sx, py - point.sy);
      if (d < bestD && d <= 18 * ratio) { best = place; bestD = d; }
    }
    if (best) return { kind: 'place', place: best, name: best.name, x: best.x, z: best.z };
    if (!this.campus.inside(point.x, point.z)) return { kind: 'outside', name: 'Outside campus', x: point.x, z: point.z };
    const building = this.campus.buildings.find(({ rings }) => insideRings(point.x, point.z, rings));
    return { kind: 'point', name: building?.props?.name || 'Map marker', x: point.x, z: point.z };
  }

  labelVisible(place) {
    if (place.landmark) return true;
    const ratio = this.full.width / Math.max(1, this.full.clientWidth);
    return !!this.view && this.view.scale >= 1.25 * ratio;
  }

  attach(handlers) {
    this.handlers = handlers;
    const canvas = this.full;
    const pointers = new Map();
    let press = null, pinch = null, longPress = 0, lastTap = 0;
    const cancelLong = () => { clearTimeout(longPress); longPress = 0; };
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        press = { x: event.clientX, y: event.clientY, moved: false, time: performance.now() };
        if (event.pointerType !== 'mouse') {
          longPress = setTimeout(() => {
            if (press && !press.moved) {
              press.moved = true;
              handlers.onPing?.(this.hitTest(press.x, press.y, this.provider?.()));
            }
          }, 600);
        }
      } else if (pointers.size === 2) {
        cancelLong();
        const [a, b] = [...pointers.values()];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
        if (press) press.moved = true;
      }
    });
    canvas.addEventListener('pointermove', event => {
      const ratio = canvas.width / Math.max(1, canvas.clientWidth);
      if (!pointers.has(event.pointerId)) {
        if (event.pointerType === 'mouse') this.updateHover(event.clientX, event.clientY);
        return;
      }
      const previous = pointers.get(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const rect = canvas.getBoundingClientRect();
        const mx = ((a.x + b.x) / 2 - rect.left) * ratio, my = ((a.y + b.y) / 2 - rect.top) * ratio;
        if (pinch.distance > 0) this.zoomBy(distance / pinch.distance, mx, my);
        pinch.distance = distance;
        return;
      }
      if (!press) return;
      if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) {
        press.moved = true;
        cancelLong();
        canvas.classList.add('dragging');
      }
      if (press.moved) this.panBy((event.clientX - previous.x) * ratio, (event.clientY - previous.y) * ratio);
    });
    const finish = event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      cancelLong();
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        canvas.classList.remove('dragging');
        if (press && !press.moved && event.type === 'pointerup') {
          const hit = this.hitTest(event.clientX, event.clientY, this.provider?.());
          const now = performance.now();
          if (now - lastTap < 320) handlers.onActivate?.(hit);
          else handlers.onSelect?.(hit);
          lastTap = now;
        }
        press = null;
      }
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; handlers.onHover?.(null); } });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const ratio = canvas.width / Math.max(1, canvas.clientWidth);
      const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      this.zoomBy(Math.exp(-clamp(delta, -240, 240) * .0035), (event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio);
    }, { passive: false });
    canvas.addEventListener('dblclick', event => event.preventDefault());
    canvas.addEventListener('contextmenu', event => {
      event.preventDefault();
      handlers.onPing?.(this.hitTest(event.clientX, event.clientY, this.provider?.()));
    });
  }

  updateHover(clientX, clientY) {
    const hit = this.hitTest(clientX, clientY, this.provider?.());
    const key = hit ? hit.kind + ':' + (hit.id || hit.place?.id || hit.name) : '';
    this.full.style.cursor = hit && hit.kind !== 'point' && hit.kind !== 'outside' ? 'pointer' : 'crosshair';
    if (key === (this.hover?.key || '')) return;
    this.hover = hit && hit.kind !== 'point' && hit.kind !== 'outside' ? { ...hit, key } : null;
    this.handlers.onHover?.(this.hover, clientX, clientY);
    this.requestDraw();
  }

  // ---- Drawing ----

  drawWorld(ctx, scale, detail) {
    const px = 1 / scale;
    const { paths } = this;
    ctx.fillStyle = palette.campus;
    ctx.fill(paths.campus, 'evenodd');
    ctx.fillStyle = palette.grass;
    ctx.fill(paths.grass, 'evenodd');
    ctx.fillStyle = palette.pitch;
    ctx.fill(paths.pitch, 'evenodd');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Road casing first, then surfaces, so junctions merge cleanly.
    for (const group of this.roadGroups) {
      if (group.path) continue;
      ctx.strokeStyle = palette.roadCase;
      ctx.lineWidth = Math.max(group.width, 2.6 * px) + 2.2 * px;
      ctx.stroke(group.shape);
    }
    for (const group of this.roadGroups) {
      ctx.strokeStyle = group.path ? palette.path : palette.road;
      ctx.lineWidth = group.path ? Math.max(2.3, 1.2 * px) : Math.max(group.width, 2.6 * px);
      ctx.stroke(group.shape);
    }
    ctx.fillStyle = '#5d88a9';
    ctx.fill(paths.courts, 'evenodd');
    ctx.fillStyle = '#bc695d';
    ctx.fill(paths.skate, 'evenodd');
    ctx.fillStyle = palette.building;
    ctx.fill(paths.buildings, 'evenodd');
    if (detail) {
      ctx.strokeStyle = palette.buildingEdge;
      ctx.lineWidth = 1.1 * px;
      ctx.stroke(paths.buildings);
    }
    ctx.fillStyle = '#62959a';
    ctx.fill(paths.berms, 'evenodd');
  }

  render(canvas, state) {
    if (!state || !this.fit(canvas)) return;
    if (canvas === this.mini) this.renderMini(canvas, state);
    else this.renderFull(canvas, state);
  }

  renderMini(canvas, state) {
    const { player } = state;
    const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
    const ratio = w / canvas.clientWidth;
    // The radar zooms out with speed so drivers see further ahead.
    const speed = Math.abs(state.speed ?? player.speed ?? 0);
    const wanted = 235 + Math.min(speed, 26) * 8.5;
    this.miniSpan += (wanted - this.miniSpan) * .12;
    const scale = Math.min(w, h * 1.84) / this.miniSpan;
    const heading = state.heading ?? 0;
    const cx = w / 2, cy = h * .56;
    const cos = Math.cos(-heading), sin = Math.sin(-heading);
    const xy = (x, z) => {
      const dx = (x - player.x) * scale, dz = (z - player.z) * scale;
      return [cx + dx * cos - dz * sin, cy + dx * sin + dz * cos];
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-heading);
    ctx.scale(scale, scale);
    ctx.translate(-player.x, -player.z);
    this.drawWorld(ctx, scale, false);
    ctx.restore();
    const inside = (x, y, pad = 0) => x >= pad && y >= pad && x <= w - pad && y <= h - pad;
    // Rays from the radar centre to the edge, for blips that are out of range.
    const toEdge = (x, y, pad) => {
      const dx = x - cx, dy = y - cy;
      const t = Math.min(
        dx > 0 ? (w - pad - cx) / dx : dx < 0 ? (pad - cx) / dx : Infinity,
        dy > 0 ? (h - pad - cy) / dy : dy < 0 ? (pad - cy) / dy : Infinity
      );
      return [cx + dx * t, cy + dy * t];
    };
    if (state.target) {
      const marker = xy(state.target.marker.x, state.target.marker.z);
      const points = [[cx, cy], ...(state.route || []).map(([x, z]) => xy(x, z)), marker];
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = '#3b2a06';
      ctx.lineWidth = 4.2 * ratio;
      ctx.stroke(linePath(points));
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.3 * ratio;
      ctx.stroke(linePath(points));
      const [mx, my] = inside(...marker, 7 * ratio) ? marker : toEdge(...marker, 7 * ratio);
      this.drawWaypointPin(ctx, mx, my, ratio * .8);
    }
    for (const ping of state.pings || []) {
      const spot = xy(ping.x, ping.z);
      const [px, py] = inside(...spot, 6 * ratio) ? spot : toEdge(...spot, 6 * ratio);
      this.drawPing(ctx, px, py, ping, ratio * .75, state.time);
    }
    for (const ride of state.rides || []) {
      const [rx, rz] = xy(ride.x, ride.z);
      if (!inside(rx, rz)) continue;
      const radius = (ride.mode === 'car' ? 2.3 : 1.55) * ratio;
      ctx.fillStyle = ride.mode === 'car' ? '#ffcc62' : ride.mode === 'scooter' ? '#ffad8a' : '#7ad5ff';
      ctx.fillRect(rx - radius, rz - radius, radius * 2, radius * 2);
    }
    this.drawGuards(ctx, state, xy, (gx, gy) => inside(gx, gy, 4 * ratio), ratio);
    for (const peer of state.peers || []) {
      if (!peer.pose) continue;
      const spot = xy(peer.pose.x, peer.pose.z);
      const within = inside(...spot, 6 * ratio);
      const [bx, by] = within ? spot : toEdge(...spot, 6 * ratio);
      ctx.globalAlpha = peer.pose.away ? .55 : 1;
      if (peer.it) this.drawItRing(ctx, bx, by, ratio * .8, state.time);
      if (within) arrow(ctx, bx, by, peer.pose.yaw - heading, 5.4 * ratio, peer.css, '#10211c', 1.2 * ratio);
      else {
        ctx.fillStyle = peer.css;
        ctx.strokeStyle = '#10211c';
        ctx.lineWidth = 1.2 * ratio;
        ctx.beginPath();
        ctx.arc(bx, by, 3.6 * ratio, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (state.selfIt) this.drawItRing(ctx, cx, cy, ratio, state.time);
    arrow(ctx, cx, cy, player.yaw - heading, 7.4 * ratio, palette.player, '#242d29', 1.5 * ratio);
    // North marker orbits the radar edge.
    const [nx, ny] = toEdge(cx + sin * 1000, cy - cos * 1000, 10 * ratio);
    ctx.fillStyle = '#222a22';
    ctx.strokeStyle = '#f7e4a3aa';
    ctx.lineWidth = ratio;
    ctx.beginPath();
    ctx.arc(nx, ny, 7.5 * ratio, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.font = '700 ' + Math.round(9 * ratio) + 'px JetBrains, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + .5 * ratio);
  }

  drawWaypointPin(ctx, x, y, ratio) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = palette.accent;
    ctx.strokeStyle = '#2b1f05';
    ctx.lineWidth = 1.6 * ratio;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-3 * ratio, -6 * ratio, -8 * ratio, -9 * ratio, -8 * ratio, -15 * ratio);
    ctx.arc(0, -15 * ratio, 8 * ratio, Math.PI, 0);
    ctx.bezierCurveTo(8 * ratio, -9 * ratio, 3 * ratio, -6 * ratio, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2b1f05';
    ctx.beginPath();
    ctx.arc(0, -15 * ratio, 3 * ratio, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawPing(ctx, x, y, ping, ratio, time = 0) {
    const pulse = (time / 1100) % 1;
    ctx.strokeStyle = ping.css;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 2 * ratio;
    ctx.beginPath();
    ctx.arc(x, y, (6 + pulse * 14) * ratio, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = ping.css;
    ctx.strokeStyle = '#0f1d24';
    ctx.lineWidth = 1.5 * ratio;
    ctx.fillRect(-5.5 * ratio, -5.5 * ratio, 11 * ratio, 11 * ratio);
    ctx.strokeRect(-5.5 * ratio, -5.5 * ratio, 11 * ratio, 11 * ratio);
    ctx.restore();
    ctx.fillStyle = '#0f1d24';
    ctx.font = '800 ' + Math.round(8 * ratio) + 'px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((ping.fromName || '?').slice(0, 1).toUpperCase(), x, y + .5 * ratio);
  }

  drawGuards(ctx, state, xy, visibleCheck, ratio) {
    for (const guard of state.guards || []) {
      const [gx, gy] = xy(guard.x, guard.z);
      if (!visibleCheck(gx, gy)) continue;
      const alert = guard.state === 'chase' || guard.state === 'warn';
      if (alert) {
        const pulse = .5 + .5 * Math.sin((state.time || 0) / 140);
        ctx.strokeStyle = guard.state === 'chase' ? '#ff4f5e' : '#ffbe4a';
        ctx.lineWidth = (1.6 + pulse * .8) * ratio;
        ctx.beginPath();
        ctx.arc(gx, gy, (6.5 + pulse * 3.5) * ratio, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = guard.state === 'chase' ? '#ff4f5e' : guard.state === 'warn' ? '#ffbe4a' : '#4a9eff';
      ctx.strokeStyle = '#0e1b26';
      ctx.lineWidth = 1.4 * ratio;
      ctx.beginPath();
      ctx.arc(gx, gy, 3.2 * ratio, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }

  drawItRing(ctx, x, y, ratio, time = 0) {
    const pulse = .5 + .5 * Math.sin(time / 140);
    ctx.strokeStyle = '#ff4f5e';
    ctx.lineWidth = (2 + pulse) * ratio;
    ctx.beginPath();
    ctx.arc(x, y, (11 + pulse * 3) * ratio, 0, TAU);
    ctx.stroke();
  }

  label(ctx, text, x, y, ratio, { color = '#eeead4', weight = 600, size = 11.5, align = 'left', box = null, occupied = null, force = false } = {}) {
    ctx.font = weight + ' ' + Math.round(size * ratio) + 'px Inter, sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width;
    const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
    const rect = [left - 3 * ratio, y - size * .7 * ratio, width + 6 * ratio, size * 1.4 * ratio];
    if (occupied) {
      const overlaps = occupied.some(r => r[0] < rect[0] + rect[2] && rect[0] < r[0] + r[2] && r[1] < rect[1] + rect[3] && rect[1] < r[1] + r[3]);
      if (overlaps && !force) return false;
      occupied.push(rect);
    }
    if (box) {
      ctx.fillStyle = box;
      roundRect(ctx, rect[0] - 2 * ratio, rect[1], rect[2] + 4 * ratio, rect[3], 5 * ratio);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#112b39';
      ctx.lineWidth = 3.5 * ratio;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    return true;
  }

  renderFull(canvas, state) {
    const { player } = state;
    if (!this.view) this.resetView(player.x, player.z, false);
    const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
    const ratio = w / canvas.clientWidth;
    const { scale, cx, cz } = this.view;
    this.fullTransform = { scale, centerX: cx, centerZ: cz };
    const xy = (x, z) => [w / 2 + (x - cx) * scale, h / 2 + (z - cz) * scale];
    const onScreen = (x, y, pad = 40) => x > -pad && y > -pad && x < w + pad && y < h + pad;
    const detail = scale >= 1.25 * ratio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cz);
    // Grid every 100 m (250 m when zoomed out), aligned to world coordinates.
    const step = scale >= .9 * ratio ? 100 : 250;
    const gx0 = Math.floor((cx - w / 2 / scale) / step) * step, gx1 = cx + w / 2 / scale;
    const gz0 = Math.floor((cz - h / 2 / scale) / step) * step, gz1 = cz + h / 2 / scale;
    ctx.strokeStyle = 'rgba(158,211,214,.08)';
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let gx = gx0; gx <= gx1; gx += step) { ctx.moveTo(gx, gz0); ctx.lineTo(gx, gz1); }
    for (let gz = gz0; gz <= gz1; gz += step) { ctx.moveTo(gx0, gz); ctx.lineTo(gx1, gz); }
    ctx.stroke();
    this.drawWorld(ctx, scale, detail);
    ctx.restore();

    if (detail) {
      ctx.fillStyle = '#b3f3de';
      for (const [xc, zc] of this.campus.crossings) {
        const [px, py] = xy(xc, zc);
        if (onScreen(px, py, 0)) ctx.fillRect(px - 1.5 * ratio, py - 1.5 * ratio, 3 * ratio, 3 * ratio);
      }
    }
    if (state.target) {
      const marker = xy(state.target.marker.x, state.target.marker.z);
      const points = [xy(player.x, player.z), ...(state.route || []).map(([x, z]) => xy(x, z)), marker];
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = '#3b2a06';
      ctx.lineWidth = 6 * ratio;
      ctx.stroke(linePath(points));
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3.4 * ratio;
      if (!state.route?.length) ctx.setLineDash([5 * ratio, 5 * ratio]);
      ctx.stroke(linePath(points));
      ctx.setLineDash([]);
    }
    if (scale >= .8 * ratio) {
      for (const ride of state.rides || []) {
        const [rx, rz] = xy(ride.x, ride.z);
        if (!onScreen(rx, rz, 0)) continue;
        const radius = (ride.mode === 'car' ? 2.6 : 1.8) * ratio * clamp(scale / (2 * ratio), .8, 1.6);
        ctx.fillStyle = ride.mode === 'car' ? '#ffcc62' : ride.mode === 'scooter' ? '#ffad8a' : '#7ad5ff';
        ctx.strokeStyle = '#13232b';
        ctx.lineWidth = .8 * ratio;
        ctx.fillRect(rx - radius, rz - radius, radius * 2, radius * 2);
        ctx.strokeRect(rx - radius, rz - radius, radius * 2, radius * 2);
      }
      this.drawGuards(ctx, state, xy, (gx, gy) => onScreen(gx, gy, 12 * ratio), ratio * 1.15);
    }

    // Labels: landmarks always, other places once zoomed in, skipping any that would overlap.
    const occupied = [];
    const selectedId = state.selected?.place?.id ?? state.selected?.id;
    for (const place of this.places) {
      if (!place.landmark) continue;
      const [px, py] = xy(place.x, place.z);
      if (!onScreen(px, py, 120 * ratio)) continue;
      const visited = state.stamps?.has(place.id);
      ctx.fillStyle = visited ? '#78e7b8' : palette.stamp;
      ctx.strokeStyle = '#112b39';
      ctx.lineWidth = 2 * ratio;
      ctx.beginPath();
      ctx.arc(px, py, 5 * ratio, 0, TAU);
      ctx.fill();
      ctx.stroke();
      if (visited) {
        ctx.strokeStyle = '#0f2a22';
        ctx.lineWidth = 1.6 * ratio;
        ctx.beginPath();
        ctx.moveTo(px - 2.4 * ratio, py);
        ctx.lineTo(px - .6 * ratio, py + 2 * ratio);
        ctx.lineTo(px + 2.6 * ratio, py - 2.2 * ratio);
        ctx.stroke();
      }
      const left = place.id === 'akash' || place.id === 'mess';
      this.label(ctx, place.name, px + (left ? -9 : 9) * ratio, py, ratio, {
        align: left ? 'right' : 'left', weight: 700, size: 12.5, occupied, force: true, color: '#fff6dc'
      });
    }
    if (detail) {
      for (const place of this.places) {
        if (place.landmark) continue;
        const [px, py] = xy(place.x, place.z);
        if (!onScreen(px, py, 0)) continue;
        const hovered = this.hover?.place?.id === place.id || selectedId === place.id;
        const shown = this.label(ctx, place.name, px + 6 * ratio, py, ratio, {
          size: 10.5, weight: hovered ? 700 : 560, color: hovered ? palette.accent : '#d9e4dc', occupied: hovered ? null : occupied
        });
        if (shown) {
          ctx.fillStyle = hovered ? palette.accent : '#c9d7cf';
          ctx.beginPath();
          ctx.arc(px, py, 2.4 * ratio, 0, TAU);
          ctx.fill();
        }
      }
    }

    if (state.target) {
      const [mx, my] = xy(state.target.marker.x, state.target.marker.z);
      this.drawWaypointPin(ctx, mx, my, ratio);
    }
    for (const ping of state.pings || []) {
      const [px, py] = xy(ping.x, ping.z);
      this.drawPing(ctx, px, py, ping, ratio, state.time);
      this.label(ctx, ping.name, px, py - 17 * ratio, ratio, { align: 'center', size: 10.5, weight: 700, color: ping.css });
    }
    if (state.selected) {
      const [sx, sy] = xy(state.selected.x, state.selected.z);
      const spin = (state.time || 0) / 900;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2 * ratio;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(sx, sy, 13 * ratio, spin + i * Math.PI / 2, spin + i * Math.PI / 2 + .9);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(sx - 5 * ratio, sy); ctx.lineTo(sx + 5 * ratio, sy);
      ctx.moveTo(sx, sy - 5 * ratio); ctx.lineTo(sx, sy + 5 * ratio);
      ctx.stroke();
    }
    for (const peer of state.peers || []) {
      if (!peer.pose) continue;
      const [bx, by] = xy(peer.pose.x, peer.pose.z);
      if (!onScreen(bx, by, 80 * ratio)) continue;
      ctx.globalAlpha = peer.pose.away ? .55 : 1;
      if (peer.it) this.drawItRing(ctx, bx, by, ratio, state.time);
      arrow(ctx, bx, by, peer.pose.yaw, 8 * ratio, peer.css, '#0f1d24', 1.6 * ratio);
      const tag = peer.name + (peer.pose.mode && peer.pose.mode !== 'walk' ? ' · ' + peer.pose.mode : '') + (peer.pose.away ? ' · away' : '');
      this.label(ctx, tag, bx, by - 17 * ratio, ratio, { align: 'center', size: 11, weight: 700, color: '#0f1d24', box: peer.css });
      ctx.globalAlpha = 1;
    }
    const [px, py] = xy(player.x, player.z);
    const pulse = ((state.time || 0) / 1400) % 1;
    ctx.strokeStyle = 'rgba(255,244,178,' + (0.55 * (1 - pulse)) + ')';
    ctx.lineWidth = 2 * ratio;
    ctx.beginPath();
    ctx.arc(px, py, (9 + pulse * 16) * ratio, 0, TAU);
    ctx.stroke();
    if (state.selfIt) this.drawItRing(ctx, px, py, ratio, state.time);
    arrow(ctx, px, py, player.yaw, 9.5 * ratio, palette.player, '#242d29', 1.8 * ratio);

    // Scale bar.
    const metres = [10, 20, 50, 100, 200, 500].find(m => m * scale >= 70 * ratio) || 500;
    const barW = metres * scale;
    const bx = 14 * ratio, by = h - 16 * ratio;
    ctx.fillStyle = 'rgba(15,38,51,.82)';
    roundRect(ctx, bx - 8 * ratio, by - 20 * ratio, barW + 16 * ratio, 30 * ratio, 6 * ratio);
    ctx.fill();
    ctx.strokeStyle = '#f2eedb';
    ctx.lineWidth = 2 * ratio;
    ctx.beginPath();
    ctx.moveTo(bx, by - 4 * ratio); ctx.lineTo(bx, by); ctx.lineTo(bx + barW, by); ctx.lineTo(bx + barW, by - 4 * ratio);
    ctx.stroke();
    this.label(ctx, metres + ' m', bx + barW / 2, by - 10 * ratio, ratio, { align: 'center', size: 10, weight: 700, color: '#f2eedb', box: 'rgba(0,0,0,0)' });
  }

  // Legacy helper: converts a click on the full map to world coordinates.
  fromClick(event) {
    const point = this.screenToWorld(event.clientX, event.clientY);
    return { x: point.x, z: point.z };
  }
}

function insideRings(x, z, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i], [xj, zj] = ring[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
  }
  return inside;
}
