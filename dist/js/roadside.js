// Kerbs, sandstone footpaths and street lamps along the main campus streets.
// OpenStreetMap has no sidewalk or street-lamp data for the campus yet, so these follow the mapped
// carriageways: a raised kerb, a paved footpath behind it, and lamps at a steady spacing on one side.
import { closestOnSegment, pointInPolygon } from './geo.js';

const T = globalThis.THREE;
const STREETS = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street']);
const KERB = .3, FOOTPATH = 2.1, EDGE = .14;
const ROAD_Y = .076, KERB_Y = .17, PATH_Y = .145;
const PIECE = 5, LAMP_GAP = 34;

function roadLength(road) {
  let total = 0;
  for (let i = 1; i < road.points.length; i++) {
    total += Math.hypot(road.points[i][0] - road.points[i - 1][0], road.points[i][1] - road.points[i - 1][1]);
  }
  return total;
}

function wantsFootpath(road) {
  if (!road.drive || road.path || road.type === 'track' || road.props.is_campus === false) return false;
  if (STREETS.has(road.type)) return true;
  if (road.type !== 'service' || ['parking_aisle', 'driveway', 'drive-through'].includes(road.props.service)) return false;
  return roadLength(road) >= 120;
}

// A flat (or vertical) quad between two points along a segment, offset sideways.
function quad(corners, normal) {
  const geometry = new T.BufferGeometry();
  const [p0, p1, p2, p3] = corners;
  geometry.setAttribute('position', new T.Float32BufferAttribute([...p0, ...p1, ...p2, ...p2, ...p1, ...p3], 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(Array(6).fill(normal).flat(), 3));
  return geometry;
}

export function buildRoadside(scene, campus, batches, textures) {
  const layer = depth => ({ side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -depth, polygonOffsetUnits: -depth });
  const kerbStone = new T.MeshStandardMaterial({ color: 0xd9b48c, roughness: .9, map: textures.pavers, ...layer(7) });
  // Campus kerbs are painted in alternating black and yellow blocks, as at the main gate.
  const kerbPaint = new T.MeshStandardMaterial({ map: stripeTexture(), roughness: .8, ...layer(7) });
  const kerb = { position: [], normal: [], uv: [] };
  const kerbQuad = (corners, normal, u0, u1) => {
    const [p0, p1, p2, p3] = corners;
    kerb.position.push(...p0, ...p1, ...p2, ...p2, ...p1, ...p3);
    for (let i = 0; i < 6; i++) kerb.normal.push(...normal);
    kerb.uv.push(u0, 0, u1, 0, u0, 1, u0, 1, u1, 0, u1, 1);
  };
  const footpath = new T.MeshStandardMaterial({ color: 0xd8a98a, roughness: .92, map: textures.pavers, ...layer(6) });

  const sports = campus.areas.filter(({ props }) => ['pitch', 'track'].includes(props.area_type));
  const inSports = (x, z) => sports.some(({ rings }) => pointInPolygon(x, z, rings));

  // A footpath piece is laid only where it would not sit on another carriageway, a building or a pitch.
  function clear(segment, x, z, kx, kz) {
    for (const other of campus.roadGrid.at(x, z)) {
      if (other === segment || !other.road.drive) continue;
      const reach = other.road.width / 2 + .45;
      if (closestOnSegment(x, z, other.a, other.b).d < reach || closestOnSegment(kx, kz, other.a, other.b).d < reach) return false;
    }
    return !campus.blocked(x, z, .35) && !inSports(x, z);
  }

  // Lamps and avenue trees keep off every mapped way, footpaths included.
  const onWay = (x, z, radius) => [...campus.roadGrid.at(x, z)]
    .some(({ a, b, road }) => closestOnSegment(x, z, a, b).d < road.width / 2 + radius);
  const lamps = [], spots = [];
  for (const road of campus.roads) {
    if (!wantsFootpath(road)) continue;
    const half = road.width / 2;
    let travelled = 0, nextLamp = LAMP_GAP / 2;
    const segments = campus.segments.filter(segment => segment.road === road);
    for (const segment of segments) {
      const { a, length } = segment;
      const fx = (segment.b[0] - a[0]) / length, fz = (segment.b[1] - a[1]) / length;
      const steps = Math.max(1, Math.round(length / PIECE));
      for (const side of [-1, 1]) {
        const nx = -fz * side, nz = fx * side;
        const at = (t, offset, y) => [a[0] + fx * t + nx * offset, y, a[1] + fz * t + nz * offset];
        const ok = [];
        for (let step = 0; step < steps; step++) {
          const t = (step + .5) / steps * length;
          const mid = half + KERB + FOOTPATH / 2;
          ok.push(clear(segment, a[0] + fx * t + nx * mid, a[1] + fz * t + nz * mid,
            a[0] + fx * t + nx * (half + KERB / 2), a[1] + fz * t + nz * (half + KERB / 2)));
        }
        // Merge consecutive clear pieces into runs, overlapping segment joints slightly so bends close up.
        for (let start = 0; start < steps; start++) {
          if (!ok[start]) continue;
          let end = start;
          while (end + 1 < steps && ok[end + 1]) end++;
          const t0 = start ? start / steps * length : -Math.min(.6, half * .2);
          const t1 = end + 1 < steps ? (end + 1) / steps * length : length + Math.min(.6, half * .2);
          const cx = a[0] + fx * (t0 + t1) / 2, cz = a[1] + fz * (t0 + t1) / 2;
          const band = (inner, outer, y, material) => batches.add(
            quad([at(t0, inner, y), at(t1, inner, y), at(t0, outer, y), at(t1, outer, y)], [0, 1, 0]), material, cx, cz);
          band(half + KERB, half + KERB + FOOTPATH, PATH_Y, footpath);
          band(half + KERB + FOOTPATH, half + KERB + FOOTPATH + EDGE, KERB_Y, kerbStone);
          // Painted kerb: top plus the road-facing riser, striped along the distance travelled (1 m per block).
          const u0 = (travelled + t0) / 2, u1 = (travelled + t1) / 2;
          kerbQuad([at(t0, half, KERB_Y), at(t1, half, KERB_Y), at(t0, half + KERB, KERB_Y), at(t1, half + KERB, KERB_Y)], [0, 1, 0], u0, u1);
          kerbQuad([at(t0, half, ROAD_Y), at(t1, half, ROAD_Y), at(t0, half, KERB_Y), at(t1, half, KERB_Y)], [-nx, 0, -nz], u0, u1);
          // Avenue trees every third piece, set back behind the footpath edge.
          for (let step = start; step <= end; step++) {
            if ((step + (side > 0 ? 0 : 1)) % 3) continue;
            const [x, , z] = at((step + .5) / steps * length, half + KERB + FOOTPATH + 1.6, 0);
            if (!onWay(x, z, 1.2)) spots.push({ x, z });
          }
          start = end;
        }
        if (side !== 1) continue;
        // Lamps stand at the back of the footpath on one side, every LAMP_GAP metres of road.
        while (nextLamp <= travelled + length) {
          const t = nextLamp - travelled;
          const step = Math.min(steps - 1, Math.floor(t / length * steps));
          const [x, , z] = at(t, half + KERB + FOOTPATH - .35, 0);
          if (ok[step] && ![...campus.roadGrid.at(x, z)].some(other => other.road !== road &&
            closestOnSegment(x, z, other.a, other.b).d < other.road.width / 2 + .5)) {
            lamps.push({ x, z, yaw: Math.atan2(-nx, -nz), reach: Math.min(3.2, half * .55 + KERB + FOOTPATH - .35) });
          }
          nextLamp += LAMP_GAP;
        }
      }
      travelled += length;
    }
  }
  const kerbGeometry = new T.BufferGeometry();
  kerbGeometry.setAttribute('position', new T.Float32BufferAttribute(kerb.position, 3));
  kerbGeometry.setAttribute('normal', new T.Float32BufferAttribute(kerb.normal, 3));
  kerbGeometry.setAttribute('uv', new T.Float32BufferAttribute(kerb.uv, 2));
  kerbGeometry.computeBoundingSphere();
  const kerbs = new T.Mesh(kerbGeometry, kerbPaint);
  kerbs.receiveShadow = true;
  scene.add(kerbs);
  const result = streetLamps(scene, lamps);
  result.spots = spots;
  return result;
}

function stripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#262626';
  ctx.fillRect(0, 0, 32, 8);
  ctx.fillStyle = '#f0c232';
  ctx.fillRect(32, 0, 32, 8);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  texture.wrapS = T.RepeatWrapping;
  texture.magFilter = T.NearestFilter;
  texture.anisotropy = 4;
  return texture;
}

function streetLamps(scene, lamps) {
  const metal = new T.MeshStandardMaterial({ color: 0x3b4246, roughness: .55, metalness: .6 });
  const plinth = new T.MeshStandardMaterial({ color: 0xc49a74, roughness: .9 });
  const lens = new T.MeshStandardMaterial({ color: 0xf4f1e6, roughness: .3, emissive: 0xffd9a0, emissiveIntensity: 0 });
  const glow = new T.MeshBasicMaterial({
    color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8
  });
  const pole = new T.CylinderGeometry(.065, .1, 7.6, 8).translate(0, 3.8, 0);
  const base = new T.BoxGeometry(.42, .55, .42).translate(0, .27, 0);
  const arm = new T.BoxGeometry(.07, .07, 1).translate(0, 0, .5);
  const head = new T.BoxGeometry(.32, .12, .62);
  const pool = new T.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
  const meshes = [
    new T.InstancedMesh(pole, metal, lamps.length), new T.InstancedMesh(base, plinth, lamps.length),
    new T.InstancedMesh(arm, metal, lamps.length), new T.InstancedMesh(head, lens, lamps.length),
    new T.InstancedMesh(pool, glow, lamps.length)
  ];
  const [poles, bases, arms, heads, pools] = meshes;
  const dummy = new T.Object3D();
  const put = (mesh, i, x, y, z, yaw, sx = 1, sy = 1, sz = 1) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  lamps.forEach(({ x, z, yaw, reach }, i) => {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    put(poles, i, x, 0, z, yaw);
    put(bases, i, x, 0, z, yaw);
    put(arms, i, x, 7.45, z, yaw, 1, 1, reach);
    put(heads, i, x + dx * reach, 7.38, z + dz * reach, yaw);
    put(pools, i, x + dx * reach, .16, z + dz * reach, yaw, 6.5, 1, 6.5);
  });
  for (const mesh of meshes) {
    mesh.frustumCulled = false;
    mesh.castShadow = mesh !== pools && mesh !== heads;
    mesh.receiveShadow = mesh !== pools;
    scene.add(mesh);
  }
  pools.renderOrder = 2;

  // Poles are solid: a small spatial hash keeps the per-frame collision test cheap.
  const cell = 16, grid = new Map();
  for (const lamp of lamps) {
    const key = Math.floor(lamp.x / cell) + ',' + Math.floor(lamp.z / cell);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(lamp);
  }
  return {
    count: lamps.length,
    setNight(night) {
      lens.emissiveIntensity = night ? 2.6 : 0;
      glow.opacity = night ? .42 : 0;
      pools.visible = night;
    },
    collides(x, z, radius) {
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const lamp of grid.get((cx + i) + ',' + (cz + j)) || []) {
          if (Math.hypot(lamp.x - x, lamp.z - z) < radius + .24) return true;
        }
      }
      return false;
    }
  };
}
