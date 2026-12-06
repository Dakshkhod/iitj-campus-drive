// The campus compound wall, following the mapped university boundary.
// OSM traces parts of that boundary along road centrelines (the east campus edge follows its own
// residential road, the west edge the highway slip roads), so the wall is nudged off any road that runs
// alongside it: outwards past campus roads, inwards away from the highway. It only opens where a road
// actually crosses the boundary, which is where the gates are.
import { closestOnSegment, pointInPolygon } from './geo.js';

const T = globalThis.THREE;
const HEIGHT = 2.4, THICK = .32, STEP = 1, PIER_EVERY = 4;
const CLEAR = .9, CROSSING = Math.cos(35 * Math.PI / 180);

// The wall is thousands of boxes (panels, piers and caps). Each is copied from one unindexed unit box,
// sized, turned about the vertical and moved into place, instead of building and converting a fresh
// BoxGeometry for every one, which made the wall one of the slowest parts of start-up.
let unitBox = null;
function box(width, height, depth, angle, x, y, z) {
  unitBox ||= new T.BoxGeometry(1, 1, 1).toNonIndexed();
  const source = unitBox.attributes.position.array, sourceNormal = unitBox.attributes.normal.array;
  const position = new Float32Array(source.length), normal = new Float32Array(source.length);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (let i = 0; i < source.length; i += 3) {
    const px = source[i] * width, py = source[i + 1] * height, pz = source[i + 2] * depth;
    position[i] = cos * px + sin * pz + x; position[i + 1] = py + y; position[i + 2] = -sin * px + cos * pz + z;
    const nx = sourceNormal[i], nz = sourceNormal[i + 2];
    normal[i] = cos * nx + sin * nz; normal[i + 1] = sourceNormal[i + 1]; normal[i + 2] = -sin * nx + cos * nz;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  return geometry;
}

export function buildBoundary(scene, campus, batches, texture) {
  const wallMaterial = new T.MeshStandardMaterial({ color: 0xd3a77b, roughness: .95, map: texture });
  const capMaterial = new T.MeshStandardMaterial({ color: 0xe9d9bd, roughness: .9 });
  const pierMaterial = new T.MeshStandardMaterial({ color: 0xc4946a, roughness: .93, map: texture });
  const roads = (x, z) => [...campus.roadGrid.at(x, z)].filter(({ road }) => road.drive);
  const external = road => /^(trunk|primary|motorway)/.test(road.type) || road.props.is_campus === false;
  const pieces = [];

  for (const { rings } of campus.boundaries) {
    const ring = rings[0].slice();
    const last = ring.at(-1);
    if (last[0] === ring[0][0] && last[1] === ring[0][1]) ring.pop();

    // Sample the outline every metre: is it a gate, and how far must the wall step aside from a road?
    const samples = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < .01) continue;
      const fx = (b[0] - a[0]) / length, fz = (b[1] - a[1]) / length;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const inward = pointInPolygon(mx + fz * 2, mz - fx * 2, rings) ? 1 : -1;
      const ix = fz * inward, iz = -fx * inward;
      for (let s = 0; s < length; s += STEP) {
        const x = a[0] + fx * s, z = a[1] + fz * s;
        let gate = false, push = 0;
        for (const segment of roads(x, z)) {
          const { road } = segment;
          if (closestOnSegment(x, z, segment.a, segment.b).d > road.width / 2 + CLEAR) continue;
          const along = Math.abs(((segment.b[0] - segment.a[0]) * fx + (segment.b[1] - segment.a[1]) * fz) / segment.length);
          if (along < CROSSING) gate = true;
          else push = push || (external(road) ? 1 : -1);
        }
        samples.push({ x, z, ix, iz, gate, push });
      }
    }

    // Step aside from parallel roads, choosing the smallest offset that clears every carriageway.
    const clearOf = (x, z) => roads(x, z).every(({ a, b, road }) => closestOnSegment(x, z, a, b).d > road.width / 2 + CLEAR);
    for (const sample of samples) {
      sample.offset = 0;
      if (!sample.push || sample.gate) continue;
      sample.offset = null;
      for (let offset = 1; offset <= 26; offset += .5) {
        const x = sample.x + sample.ix * offset * sample.push, z = sample.z + sample.iz * offset * sample.push;
        if (clearOf(x, z)) { sample.offset = offset * sample.push; break; }
      }
      if (sample.offset === null) sample.gate = true;
    }
    // Hold each step-aside a few metres either side, so the wall does not zigzag back onto the road.
    const held = samples.map((sample, i) => {
      let best = sample.offset || 0;
      for (let k = -5; k <= 5; k++) {
        const other = samples[(i + k + samples.length) % samples.length];
        if (!other.gate && Math.abs(other.offset || 0) > Math.abs(best)) best = other.offset;
      }
      return best;
    });
    samples.forEach((sample, i) => {
      sample.px = sample.x + sample.ix * held[i];
      sample.pz = sample.z + sample.iz * held[i];
      if (!sample.gate && (!clearOf(sample.px, sample.pz) || campus.blocked(sample.px, sample.pz, .3))) sample.gate = true;
    });

    // Continuous runs between gates become wall, with a pier every few metres and gate posts at the ends.
    const start = samples.findIndex(sample => sample.gate);
    const order = start < 0 ? samples : samples.slice(start).concat(samples.slice(0, start));
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        let previous = run[0];
        for (let i = 1; i < run.length; i++) {
          if (i % PIER_EVERY && i !== run.length - 1) continue;
          pieces.push({ a: [previous.px, previous.pz], b: [run[i].px, run[i].pz] });
          previous = run[i];
        }
        run.forEach((sample, i) => {
          if (i % PIER_EVERY === 0 || i === run.length - 1) sample.pier = start >= 0 && (i === 0 || i === run.length - 1) ? 'gate' : 'pier';
        });
      }
      run = [];
    };
    for (const sample of order) {
      if (sample.gate) flush();
      else run.push(sample);
    }
    if (start < 0) run.push(order[0]);
    flush();

    for (const sample of samples) {
      if (!sample.pier) continue;
      const gate = sample.pier === 'gate';
      const size = gate ? .75 : .46, tall = gate ? HEIGHT + .9 : HEIGHT + .25;
      batches.add(box(size, tall, size, 0, sample.px, tall / 2, sample.pz), pierMaterial, sample.px, sample.pz, true);
      batches.add(box(size + .12, .1, size + .12, 0, sample.px, tall + .05, sample.pz), capMaterial, sample.px, sample.pz);
    }
  }

  for (const { a, b } of pieces) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .05) continue;
    const angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    batches.add(box(length + .02, HEIGHT, THICK, angle, cx, HEIGHT / 2, cz), wallMaterial, cx, cz, true);
    batches.add(box(length + .02, .09, THICK + .12, angle, cx, HEIGHT + .045, cz), capMaterial, cx, cz);
  }

  // The wall is solid: a spatial hash keeps the collision test cheap.
  const cell = 24, grid = new Map();
  for (const piece of pieces) {
    const [x0, x1] = [Math.min(piece.a[0], piece.b[0]), Math.max(piece.a[0], piece.b[0])];
    const [z0, z1] = [Math.min(piece.a[1], piece.b[1]), Math.max(piece.a[1], piece.b[1])];
    for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) {
      for (let gz = Math.floor(z0 / cell); gz <= Math.floor(z1 / cell); gz++) {
        const key = gx + ',' + gz;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(piece);
      }
    }
  }
  return {
    pieces,
    collides(x, z, radius) {
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const { a, b } of grid.get((cx + i) + ',' + (cz + j)) || []) {
          if (closestOnSegment(x, z, a, b).d < radius + THICK / 2 + .05) return true;
        }
      }
      return false;
    }
  };
}
