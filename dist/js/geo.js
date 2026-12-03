const origin = [73.1147, 26.4727];
const radians = Math.PI / 180;
const scale = 6371008.8 * Math.cos(origin[1] * radians);
const mercator = lat => Math.asinh(Math.tan(lat * radians));
const originY = mercator(origin[1]);

export function project([lng, lat]) {
  return [(lng - origin[0]) * radians * scale, (originY - mercator(lat)) * scale];
}

export function unproject(x, z) {
  return [origin[0] + x / (scale * radians), Math.atan(Math.sinh(originY - z / scale)) / radians];
}

export function closestOnSegment(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  const px = a[0] + dx * t, pz = a[1] + dz * t;
  return { x: px, z: pz, t, d: Math.hypot(px - x, pz - z) };
}

export function inRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(x, z, rings) {
  return inRing(x, z, rings[0]) && !rings.slice(1).some(ring => inRing(x, z, ring));
}

export function extent(points) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of points) {
    bounds[0] = Math.min(x, bounds[0]);
    bounds[1] = Math.min(z, bounds[1]);
    bounds[2] = Math.max(x, bounds[2]);
    bounds[3] = Math.max(z, bounds[3]);
  }
  return bounds;
}

export class Grid {
  constructor(size) {
    this.size = size;
    this.cells = new Map();
  }

  add(bounds, value) {
    const [left, top, right, bottom] = bounds.map(n => Math.floor(n / this.size));
    for (let z = top; z <= bottom; z++) for (let x = left; x <= right; x++) {
      const key = x + ',' + z;
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(value);
    }
  }

  at(x, z) {
    return this.cells.get(Math.floor(x / this.size) + ',' + Math.floor(z / this.size)) || [];
  }
}

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const heading = (dx, dz) => Math.atan2(dx, -dz);