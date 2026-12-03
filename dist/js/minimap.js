const palette = {
  background: '#102836', campus: '#2e4646', grass: '#38634f', pitch: '#5b8e5d',
  building: '#dfad7c', road: '#b8cbd1', path: '#8ca7a8', accent: '#ffcb55',
  stamp: '#ffd6a6', player: '#fff4b2'
};

function polygon(context, rings) {
  context.beginPath();
  for (const ring of rings) {
    if (!ring.length) continue;
    context.moveTo(...ring[0]);
    for (let i = 1; i < ring.length; i++) context.lineTo(...ring[i]);
    context.closePath();
  }
  context.fill('evenodd');
}

function line(context, points) {
  if (!points.length) return;
  context.beginPath();
  context.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) context.lineTo(...points[i]);
  context.stroke();
}

export class CampusMap {
  constructor(campus, mini, full) {
    this.campus = campus;
    this.mini = mini;
    this.full = full;
    this.layer = document.createElement('canvas');
    const [xmin, zmin, xmax, zmax] = campus.bounds;
    this.x0 = xmin - 100;
    this.z0 = zmin - 105;
    this.width = xmax - xmin + 200;
    this.height = zmax - zmin + 210;
    this.layer.width = Math.ceil(this.width);
    this.layer.height = Math.ceil(this.height);
    const ctx = this.layer.getContext('2d');
    ctx.translate(-this.x0, -this.z0);
    ctx.fillStyle = palette.background;
    ctx.fillRect(this.x0, this.z0, this.width, this.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = palette.campus;
    for (const { rings } of campus.boundaries) polygon(ctx, rings);
    for (const { rings, props } of campus.greens) {
      ctx.fillStyle = props.g === 'pitch' ? palette.pitch : palette.grass;
      polygon(ctx, rings);
    }
    for (const path of [true, false]) {
      for (const road of campus.roads) {
        if (road.path !== path) continue;
        ctx.strokeStyle = path ? palette.path : palette.road;
        ctx.lineWidth = path ? 2.3 : Math.max(4.4, road.width * .70);
        line(ctx, road.points);
      }
    }
    for (const { rings, props } of campus.areas) {
      if (props.sport === 'skateboard') ctx.fillStyle = '#bc695d';
      else if (/Tennis|Basketball|Volleyball/.test(props.name || '')) ctx.fillStyle = '#5d88a9';
      else continue;
      polygon(ctx, rings);
    }
    ctx.fillStyle = palette.building;
    for (const { rings } of campus.buildings) polygon(ctx, rings);
    ctx.fillStyle = '#62959a';
    for (const { rings } of campus.berms) polygon(ctx, rings);
  }

  fit(canvas) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return false;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return true;
  }

  render(canvas, player, target, route, stamps, selected, peers = [], rides = []) {
    if (!this.fit(canvas)) return;
    const mini = canvas === this.mini;
    const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
    const ratio = w / canvas.clientWidth;
    const scale = mini ? Math.min(w / 245, h / 133) : Math.min((w - 24 * ratio) / this.width, (h - 16 * ratio) / this.height);
    const centerX = mini ? player.x : this.x0 + this.width / 2;
    const centerZ = mini ? player.z : this.z0 + this.height / 2;
    const xy = (x, z) => [w / 2 + (x - centerX) * scale, h / 2 + (z - centerZ) * scale];
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, w, h);
    const [x, z] = xy(this.x0, this.z0);
    ctx.drawImage(this.layer, x, z, this.width * scale, this.height * scale);
    const step = (mini ? 50 : 250) * scale;
    ctx.strokeStyle = 'rgba(158,211,214,.11)';
    ctx.lineWidth = 1;
    for (let px = ((x % step) + step) % step; px < w; px += step) line(ctx, [[px, 0], [px, h]]);
    for (let py = ((z % step) + step) % step; py < h; py += step) line(ctx, [[0, py], [w, py]]);
    if (target) {
      const marker = xy(target.marker.x, target.marker.z);
      const points = route.length ? [xy(player.x, player.z), ...route.map(pair => xy(...pair)), marker] : [xy(player.x, player.z), marker];
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = (mini ? 1.9 : 2.2) * ratio;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (!route.length) ctx.setLineDash([4 * ratio, 4 * ratio]);
      line(ctx, points);
      ctx.setLineDash([]);
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(...marker, (mini ? 4.1 : 5.4) * ratio, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [xc, zc] of this.campus.crossings) {
      ctx.fillStyle = '#b3f3de';
      const [px, py] = xy(xc, zc);
      if (px < 0 || py < 0 || px > w || py > h) continue;
      ctx.fillRect(px - 1.25 * ratio, py - 1.25 * ratio, 2.5 * ratio, 2.5 * ratio);
    }
    if (!mini) {
      this.fullTransform = { scale, centerX, centerZ };
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + Math.round(11.5 * ratio) + 'px Inter, sans-serif';
      for (const destination of this.campus.destinations) {
        const [px, py] = xy(destination.x, destination.z);
        const visited = stamps.has(destination.id);
        ctx.fillStyle = visited ? '#78e7b8' : palette.stamp;
        ctx.beginPath();
        ctx.arc(px, py, 3.5 * ratio, 0, Math.PI * 2);
        ctx.fill();
        const left = destination.id === 'akash' || destination.id === 'mess';
        const labelX = px + (left ? -7 : 7) * ratio;
        ctx.textAlign = left ? 'right' : 'left';
        ctx.strokeStyle = '#112b39';
        ctx.lineWidth = 3.5 * ratio;
        ctx.strokeText(destination.name, labelX, py);
        ctx.fillStyle = '#eeead4';
        ctx.fillText(destination.name, labelX, py);
      }
      if (selected) {
        const [px, py] = xy(selected.x, selected.z);
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 1.6 * ratio;
        ctx.beginPath();
        ctx.arc(px, py, 8.5 * ratio, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (const ride of rides) {
      const [rx, rz] = xy(ride.x, ride.z);
      if (rx < 0 || rz < 0 || rx > w || rz > h) continue;
      const radius = (ride.mode === 'car' ? 2.3 : 1.55) * ratio;
      ctx.fillStyle = ride.mode === 'car' ? '#ffcc62' : ride.mode === 'scooter' ? '#ffad8a' : '#7ad5ff';
      ctx.fillRect(rx - radius, rz - radius, radius * 2, radius * 2);
    }
    for (const { pose } of peers) {
      if (!pose) continue;
      const dot = xy(pose.x, pose.z);
      ctx.fillStyle = '#8beacb';
      ctx.strokeStyle = '#25342d';
      ctx.lineWidth = ratio;
      ctx.beginPath();
      ctx.arc(...dot, 3.5 * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    const [px, py] = xy(player.x, player.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(player.yaw);
    ctx.scale(ratio, ratio);
    ctx.fillStyle = palette.player;
    ctx.strokeStyle = '#242d29';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8.6);
    ctx.lineTo(5.8, 6.1);
    ctx.lineTo(0, 3.6);
    ctx.lineTo(-5.8, 6.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  fromClick(event) {
    const { scale, centerX, centerZ } = this.fullTransform;
    const rect = this.full.getBoundingClientRect();
    const x = (event.clientX - rect.left) * this.full.width / rect.width;
    const z = (event.clientY - rect.top) * this.full.height / rect.height;
    return { x: (x - this.full.width / 2) / scale + centerX, z: (z - this.full.height / 2) / scale + centerZ };
  }
}