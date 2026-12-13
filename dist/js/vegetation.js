// Trees, shrubs, flowers and grass. Mapped OpenStreetMap trees keep their positions; avenue trees line
// the footpaths; lawns get shrubs, flower beds and grass; open desert gets the khejri and scrub typical
// of the Thar around Jodhpur. Everything is instanced per area cell and culled by distance and view.
import { closestOnSegment, pointInPolygon, project } from './geo.js';

const T = globalThis.THREE;

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Merge parts into one geometry with per-vertex colours. Each part: { geometry, color, jitter, normals }.
function merge(parts, rng) {
  // Unindexed output, written straight into arrays sized up front.
  let total = 0;
  for (const { geometry } of parts) total += geometry.index ? geometry.index.count : geometry.attributes.position.count;
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), color = new Float32Array(total * 3);
  let o = 0;
  for (const { geometry, color: base, jitter = 0, center } of parts) {
    const pos = geometry.attributes.position, nor = geometry.attributes.normal, index = geometry.index;
    const tint = new T.Color(base);
    const partShade = 1 + (rng() - .5) * jitter;
    const count = index ? index.count : pos.count;
    for (let k = 0; k < count; k++, o += 3) {
      const i = index ? index.getX(k) : k;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      position[o] = x; position[o + 1] = y; position[o + 2] = z;
      if (center) {
        // Foliage: normals point out from the clump centre (softly upward) for a rounded, leafy shade.
        const nx = x - center[0], ny = y - center[1] + .35, nz = z - center[2];
        const length = Math.hypot(nx, ny, nz) || 1;
        normal[o] = nx / length; normal[o + 1] = ny / length; normal[o + 2] = nz / length;
      } else { normal[o] = nor.getX(i); normal[o + 1] = nor.getY(i); normal[o + 2] = nor.getZ(i); }
      // Shade by position, not per vertex, so shared corners match and leaves stay smooth; tips catch more light.
      const shade = partShade * (1 + jitter * .35 * Math.sin(x * 7.1 + z * 5.3 + y * 3.7)) * (center ? .86 + .22 * Math.min(1, Math.max(0, (y - center[1]) * .8 + .5)) : 1);
      color[o] = tint.r * shade; color[o + 1] = tint.g * shade; color[o + 2] = tint.b * shade;
    }
    geometry.dispose();
  }
  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.BufferAttribute(position, 3));
  merged.setAttribute('normal', new T.BufferAttribute(normal, 3));
  merged.setAttribute('color', new T.BufferAttribute(color, 3));
  merged.computeBoundingSphere();
  return merged;
}

// An irregular leafy clump: an icosphere pushed in and out by smooth noise.
function clump(rng, radius, detail, sx = 1, sy = 1, sz = 1) {
  const geometry = new T.IcosahedronGeometry(radius, detail);
  const pos = geometry.attributes.position;
  const a = rng() * 9, b = rng() * 9, c = rng() * 9;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const bump = 1 + .16 * Math.sin(x * 4.1 / radius + a) * Math.cos(z * 3.7 / radius + b) + .1 * Math.sin(y * 5.3 / radius + c);
    pos.setXYZ(i, x * bump * sx, y * bump * sy, z * bump * sz);
  }
  return geometry;
}

function limb(from, to, r0, r1) {
  const a = new T.Vector3(...from), b = new T.Vector3(...to);
  const length = a.distanceTo(b);
  const geometry = new T.CylinderGeometry(r1, r0, length, 7, 1, true);
  geometry.translate(0, length / 2, 0);
  geometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  geometry.translate(...from);
  return geometry;
}

const BARK = 0x6b4a33, BARK_PALE = 0x8f7a63;
const LEAF = [0x4f7a34, 0x5d8a3a, 0x3f6b30];

// Neem-like shade tree: stout trunk, forked boughs, broad rounded crown. ~7 m tall.
function neem(rng, detail) {
  const parts = [{ geometry: limb([0, 0, 0], [0, 2.4, 0], .26, .19), color: BARK, jitter: .2 }];
  const blobs = detail ? 6 : 2;
  for (let i = 0; i < 3; i++) {
    const angle = i / 3 * Math.PI * 2 + rng();
    const tip = [Math.cos(angle) * 1.3, 3.9 + rng() * .5, Math.sin(angle) * 1.3];
    if (detail) parts.push({ geometry: limb([0, 2.3, 0], tip, .15, .07), color: BARK, jitter: .2 });
  }
  for (let i = 0; i < blobs; i++) {
    const angle = i / blobs * Math.PI * 2 + rng() * .6;
    const spread = i === 0 ? 0 : 1.35 + rng() * .5;
    const center = [Math.cos(angle) * spread, 4.5 + rng() * .9 + (i === 0 ? .7 : 0), Math.sin(angle) * spread];
    const geometry = clump(rng, detail ? 1.55 + rng() * .4 : 2.7, detail ? 2 : 0, 1.1, .82, 1.1).translate(...center);
    parts.push({ geometry, color: LEAF[i % 3], jitter: .28, center });
  }
  return merge(parts, rng);
}

// Khejri / desert acacia: leaning trunk, open umbrella canopy of grey-green foliage. ~5 m tall.
function khejri(rng, detail) {
  const lean = .35 + rng() * .3;
  const parts = [{ geometry: limb([0, 0, 0], [lean, 2.3, 0], .2, .13), color: BARK_PALE, jitter: .25 }];
  if (detail) {
    for (const angle of [0, 2.1, 4.2]) {
      parts.push({ geometry: limb([lean, 2.2, 0], [lean + Math.cos(angle) * 1.6, 3.3, Math.sin(angle) * 1.6], .1, .05), color: BARK_PALE, jitter: .2 });
    }
  }
  const blobs = detail ? 5 : 1;
  for (let i = 0; i < blobs; i++) {
    const angle = i / blobs * Math.PI * 2;
    const spread = detail ? (i ? 1.6 : 0) : 0;
    const center = [lean + Math.cos(angle) * spread, 3.7 + rng() * .3, Math.sin(angle) * spread];
    const geometry = clump(rng, detail ? 1.35 : 2.7, detail ? 2 : 0, 1.3, .42, 1.3).translate(...center);
    parts.push({ geometry, color: [0x7d8f4d, 0x6f8546, 0x8a9a58][i % 3], jitter: .3, center });
  }
  return merge(parts, rng);
}

// Ashoka (Polyalthia longifolia): the tall, narrow avenue tree of Indian campuses. ~9 m tall.
function ashoka(rng, detail) {
  const parts = [{ geometry: limb([0, 0, 0], [0, 7.6, 0], .16, .06), color: BARK, jitter: .2 }];
  const tiers = detail ? 6 : 2;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const center = [(rng() - .5) * .2, 1.6 + t * 6.6, (rng() - .5) * .2];
    const radius = (1.15 - t * .7) * (detail ? 1 : 1.25);
    const geometry = clump(rng, radius, detail ? 2 : 0, 1, detail ? 1.25 : 2.6, 1).translate(...center);
    parts.push({ geometry, color: [0x2f5f2c, 0x3a6b31, 0x285529][i % 3], jitter: .25, center });
  }
  return merge(parts, rng);
}

function bush(rng, flowering) {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const angle = i / 4 * Math.PI * 2 + rng();
    const center = [Math.cos(angle) * .35, .5 + rng() * .25, Math.sin(angle) * .35];
    parts.push({ geometry: clump(rng, .55 + rng() * .15, 1, 1, .85, 1).translate(...center), color: LEAF[i % 3], jitter: .3, center });
  }
  if (flowering) {
    // Bougainvillea blooms: clusters of magenta and coral over the foliage.
    for (let i = 0; i < 9; i++) {
      const angle = rng() * Math.PI * 2, height = .55 + rng() * .45;
      const center = [Math.cos(angle) * .65, height, Math.sin(angle) * .65];
      parts.push({ geometry: clump(rng, .17 + rng() * .08, 0).translate(...center), color: rng() < .7 ? 0xd2367a : 0xf0705a, jitter: .2, center });
    }
  }
  return merge(parts, rng);
}

// Dry desert scrub: sparse woody stems with a few olive tufts.
function scrub(rng) {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const angle = rng() * Math.PI * 2, reach = .35 + rng() * .3;
    const tip = [Math.cos(angle) * reach, .45 + rng() * .35, Math.sin(angle) * reach];
    parts.push({ geometry: limb([0, 0, 0], tip, .03, .012), color: 0x7a634a, jitter: .2 });
    parts.push({ geometry: clump(rng, .2 + rng() * .1, 0).translate(...tip), color: rng() < .5 ? 0x8c8a4e : 0x9b8f5c, jitter: .3, center: tip });
  }
  return merge(parts, rng);
}

// Grass tuft: a fan of thin tapering blades.
function tuft(rng, dry) {
  const position = [], color = [];
  const base = new T.Color(dry ? 0xb49a5c : 0x6f9a3e), tip = new T.Color(dry ? 0xdcc78a : 0xa7c45c);
  for (let i = 0; i < 9; i++) {
    const angle = rng() * Math.PI * 2, lean = .15 + rng() * .25, height = .28 + rng() * .3, width = .025;
    const cx = Math.cos(angle), cz = Math.sin(angle);
    const px = -cz * width, pz = cx * width;
    const top = [cx * lean, height, cz * lean];
    position.push(px, 0, pz, -px, 0, -pz, ...top);
    color.push(base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(Array(position.length / 3).fill([0, 1, 0]).flat(), 3));
  return geometry;
}

function flowerBed(rng) {
  const parts = [];
  const colors = [0xf2c230, 0xe2452f, 0xf38bb3, 0xffffff, 0xf08a24];
  const hue = colors[Math.floor(rng() * colors.length)];
  for (let i = 0; i < 14; i++) {
    const x = (rng() - .5) * 1.6, z = (rng() - .5) * 1.6;
    parts.push({ geometry: clump(rng, .16, 0, 1, .7, 1).translate(x, .14, z), color: 0x4c7a34, jitter: .25, center: [x, .1, z] });
    parts.push({ geometry: clump(rng, .07, 0).translate(x, .3, z), color: hue, jitter: .15, center: [x, .3, z] });
  }
  return merge(parts, rng);
}

export function buildVegetation(scene, campus, extraSpots = []) {
  const detailRange = 190, farRange = 1500, coverScale = 1;
  const rng = seeded(4421);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .86 });
  const grassMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: T.DoubleSide });
  // Species: high and low detail geometry, distance at which it switches, and whether it casts shadow.
  const species = {
    neem: { hi: [0, 1, 2].map(() => neem(rng, true)), lo: neem(rng, false), shadow: true },
    khejri: { hi: [0, 1, 2].map(() => khejri(rng, true)), lo: khejri(rng, false), shadow: true },
    ashoka: { hi: [0, 1].map(() => ashoka(rng, true)), lo: ashoka(rng, false), shadow: true },
    bush: { hi: [bush(rng, false), bush(rng, false)], lo: null, shadow: true, range: 260 },
    bloom: { hi: [bush(rng, true), bush(rng, true)], lo: null, shadow: true, range: 260 },
    scrub: { hi: [scrub(rng), scrub(rng), scrub(rng)], lo: null, shadow: false, range: 220 },
    flowers: { hi: [flowerBed(rng), flowerBed(rng), flowerBed(rng)], lo: null, shadow: false, range: 160 },
    grass: { hi: [tuft(rng, false), tuft(rng, false)], lo: null, shadow: false, range: 75, material: grassMaterial },
    dry: { hi: [tuft(rng, true), tuft(rng, true)], lo: null, shadow: false, range: 75, material: grassMaterial }
  };

  const placed = Object.fromEntries(Object.keys(species).map(name => [name, []]));
  // Playing surfaces and car parks stay clear: no trees, shrubs or grass tufts on a pitch, court, track,
  // skatepark or parking lot, nor within a metre and a half of their edges.
  const clearAreas = [
    ...campus.greens.filter(({ props }) => props.g === 'pitch'),
    ...campus.areas.filter(({ props }) => props.category === 'sports' || props.category === 'parking' ||
      ['pitch', 'track', 'parking', 'bicycle_parking'].includes(props.area_type))
  ].map(({ rings }) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of rings[0]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return { rings, x0, z0, x1, z1 };
  });
  const CLEAR_MARGIN = 1.5;
  const onPlayingArea = (x, z, radius) => clearAreas.some(({ rings, x0, z0, x1, z1 }) => {
    const pad = radius + CLEAR_MARGIN;
    if (x < x0 - pad || x > x1 + pad || z < z0 - pad || z > z1 + pad) return false;
    if (pointInPolygon(x, z, rings)) return true;
    return rings[0].some((a, i, ring) => closestOnSegment(x, z, a, ring[(i + 1) % ring.length]).d < pad);
  });
  const free = (x, z, radius) => campus.surface(x, z).name === 'DESERT' && !campus.blocked(x, z, radius) && campus.inside(x, z) &&
    !onPlayingArea(x, z, radius) && !campus.interiors?.inVenueClearing?.(x, z, radius);
  // Lawns to plant: grass, parks and gardens, never the playing fields mapped as green.
  const greens = [...campus.greens.filter(({ props }) => props.g !== 'pitch'),
    ...campus.areas.filter(({ props }) => ['park', 'garden', 'grassland'].includes(props.area_type))];
  const inGreen = (x, z) => greens.some(({ rings }) => pointInPolygon(x, z, rings));

  // 1. Mapped trees and bushes keep their real positions; species follows the setting.
  for (const [name, list] of [['full', true], ['bush', false]]) {
    const coords = campus.trees[name] || [];
    for (let i = 0; i < coords.length; i += 2) {
      const [x, z] = project([coords[i], coords[i + 1]]);
      if (!free(x, z, .8)) continue;
      const roll = rng();
      if (!list) placed[roll < .35 ? 'bloom' : 'bush'].push([x, z]);
      else placed[inGreen(x, z) ? (roll < .65 ? 'neem' : 'ashoka') : (roll < .6 ? 'khejri' : 'neem')].push([x, z]);
    }
  }
  // 2. Avenue trees behind the footpaths.
  for (const { x, z } of extraSpots) {
    if (free(x, z, 1)) placed[rng() < .6 ? 'ashoka' : 'neem'].push([x, z]);
  }
  // 3. Lawns and gardens: shrubs, flower beds, a few shade trees, lots of grass.
  for (const { rings } of greens) {
    const ring = rings[0];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    const area = (x1 - x0) * (z1 - z0);
    const tries = Math.min(900, Math.round(area / 55));
    for (let i = 0; i < tries; i++) {
      const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0);
      if (!pointInPolygon(x, z, rings) || !free(x, z, .6)) continue;
      const roll = rng();
      placed[roll < .55 ? 'grass' : roll < .72 ? 'flowers' : roll < .86 ? 'bush' : roll < .93 ? 'bloom' : 'neem'].push([x, z]);
    }
  }
  // 4. Open desert inside the campus: khejri, scrub and dry grass.
  for (const { rings } of campus.boundaries) {
    const ring = rings[0];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    const tries = Math.min(26000, Math.round((x1 - x0) * (z1 - z0) / 160));
    for (let i = 0; i < tries; i++) {
      const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0);
      if (!pointInPolygon(x, z, rings) || !free(x, z, 1.2) || inGreen(x, z)) continue;
      const roll = rng();
      placed[roll < .5 ? 'dry' : roll < .86 ? 'scrub' : roll < .96 ? 'khejri' : 'neem'].push([x, z]);
    }
  }

  // Bin into cells; each cell gets one InstancedMesh per species variant (and a low-detail one for trees).
  const CELL = 220;
  const cells = new Map();
  const dummy = new T.Object3D();
  const tint = new T.Color();
  const white = new T.Color(0xffffff);
  for (const [name, points] of Object.entries(placed)) {
    const spec = species[name];
    for (const [x, z] of points) {
      const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
      if (!cells.has(key)) cells.set(key, { x: (Math.floor(x / CELL) + .5) * CELL, z: (Math.floor(z / CELL) + .5) * CELL, lists: {} });
      const cell = cells.get(key);
      (cell.lists[name] ||= []).push([x, z, rng(), rng()]);
    }
    spec.count = points.length;
  }
  // One InstancedMesh per species variant for the whole campus (about 25 draw calls in all, instead of
  // one per variant per cell). Each cell keeps its instances ready-made; when the set of cells in view
  // changes, the visible cells' instances are copied into those meshes. Same trees, same ranges.
  const kinds = new Map();
  const kindFor = (key, geometry, mat, castShadow, role, range) => {
    if (!kinds.has(key)) kinds.set(key, { geometry, mat, castShadow, role, range, capacity: 0, mesh: null });
    return kinds.get(key);
  };
  const groups = [];
  for (const cell of cells.values()) {
    const group = { x: cell.x, z: cell.z, parts: [] };
    for (const [name, list] of Object.entries(cell.lists)) {
      const spec = species[name];
      const variants = spec.hi.length;
      const pack = (kind, items) => {
        const matrices = new Float32Array(items.length * 16), colors = new Float32Array(items.length * 3);
        items.forEach(([x, z, seed, size], i) => {
          const scale = name === 'grass' || name === 'dry' ? .8 + size * .7 : name === 'flowers' ? .9 + size * .4 : .75 + size * .55;
          dummy.position.set(x, 0, z);
          dummy.rotation.set(0, seed * Math.PI * 2, 0);
          dummy.scale.setScalar(scale);
          dummy.updateMatrix();
          dummy.matrix.toArray(matrices, i * 16);
          tint.setHSL(.08 + seed * .06, .25, .45 + size * .12).lerp(white, .62).toArray(colors, i * 3);
        });
        kind.capacity += items.length;
        group.parts.push({ kind, matrices, colors, count: items.length });
      };
      for (let v = 0; v < variants; v++) {
        const items = list.filter(([, , seed]) => Math.floor(seed * variants) === v);
        if (!items.length) continue;
        pack(kindFor(name + ':' + v, spec.hi[v], spec.material || material, spec.shadow, spec.lo ? 'hi' : 'ranged', spec.range * coverScale), items);
      }
      if (spec.lo) pack(kindFor(name + ':lo', spec.lo, spec.material || material, false, 'lo', 0), list);
    }
    groups.push(group);
  }
  for (const kind of kinds.values()) {
    const mesh = new T.InstancedMesh(kind.geometry, kind.mat, kind.capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(kind.capacity * 3), 3);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = kind.castShadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    kind.mesh = mesh;
  }

  const frustum = new T.Frustum(), matrix = new T.Matrix4(), sphere = new T.Sphere(new T.Vector3(), CELL * .75 + 12);
  let shown = [], next = [];
  return {
    counts: Object.fromEntries(Object.entries(species).map(([name, spec]) => [name, spec.count])),
    // Where everything was planted, by species (for tests and debugging).
    placed,
    // Show detailed trees near the camera, simple ones further out, and nothing outside the view.
    update(camera) {
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix);
      const { x: cx, z: cz } = camera.position;
      next.length = 0;
      for (const group of groups) {
        sphere.center.set(group.x, 4, group.z);
        const distance = Math.hypot(group.x - cx, group.z - cz);
        if (!(distance < CELL || frustum.intersectsSphere(sphere))) continue;
        const near = distance < detailRange, far = !near && distance < farRange;
        for (const part of group.parts) {
          const { role, range } = part.kind;
          if (role === 'hi' ? near : role === 'lo' ? far : distance < range + CELL * .7) next.push(part);
        }
      }
      // Usually nothing changed since the last frame: then there is nothing to do.
      if (next.length === shown.length && next.every((part, i) => part === shown[i])) return;
      [shown, next] = [next, shown];
      for (const kind of kinds.values()) kind.mesh.count = 0;
      for (const part of shown) {
        const mesh = part.kind.mesh;
        mesh.instanceMatrix.array.set(part.matrices, mesh.count * 16);
        mesh.instanceColor.array.set(part.colors, mesh.count * 3);
        mesh.count += part.count;
      }
      for (const kind of kinds.values()) {
        const mesh = kind.mesh;
        mesh.visible = mesh.count > 0;
        // Upload only the filled part of each buffer.
        mesh.instanceMatrix.updateRange.count = mesh.count * 16;
        mesh.instanceColor.updateRange.count = mesh.count * 3;
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      }
    }
  };
}
