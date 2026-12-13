import { clamp, closestOnSegment, extent, pointInPolygon, project, turnTo } from './geo.js';
import { OPEN_VENUE_IDS } from './interiors-data.js';
import { buildOpenVenues, buildPortalMarkers, BuildingInteriorManager } from './interiors-3d.js';
import { SHAMIYANA_STORE_IDS } from './shamiyana-data.js';
import { buildShamiyana } from './shamiyana-3d.js';
import { buildRoadside } from './roadside.js';
import { makeTextures } from './textures.js';
import { buildVegetation } from './vegetation.js';
import { flattenByMaterial, mergeModelsByCell, splitDetail } from './merge.js';
import { lowPower } from './quality.js';
import { detailFacades, facadeMaterials, isBuildingModel, planFacades } from './facades.js';
import { buildBoundary } from './boundary.js';

const T = globalThis.THREE;
const paint = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: .94, ...options });
const boxGeometry = new T.BoxGeometry(1, 1, 1);

export const DAY_CYCLE_SECONDS = 28 * 60;
export function realWorldPhase(now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  if (h >= 6 && h < 17.5) return (h - 6) / 11.5 * .48;
  if (h >= 17.5 && h < 18.75) return .48 + (h - 17.5) / 1.25 * .16;
  if (h >= 18.75) return .67 + (h - 18.75) / 10.5 * .26;
  if (h < 5.25) return .67 + (h + 5.25) / 10.5 * .26;
  return .95 + (h - 5.25) / .75 * .05;
}
const DAY_STOPS = [
  { p: .00, name: 'Sunrise', az: 1.25, sky: 0x277fc4, horizon: 0xffc182, fog: 0xbaac9d, dust: 0xcf985b, sun: 0xffdfaa, ambient: 0xc0ddff, ground: 0xa66d48, power: 1.85, fill: .94, altitude: .22, glow: 1.0, stars: 0, night: false },
  { p: .14, name: 'Morning', az: .55, sky: 0x258fd3, horizon: 0xc9e9f4, fog: 0xbacbd3, dust: 0xdab678, sun: 0xffefcf, ambient: 0xd4edff, ground: 0xb08153, power: 2.04, fill: 1.02, altitude: .62, glow: 1.0, stars: 0, night: false },
  { p: .32, name: 'Daylight', az: -.10, sky: 0x258fd3, horizon: 0xc9e9f4, fog: 0xbacbd3, dust: 0xdab678, sun: 0xffefcf, ambient: 0xd4edff, ground: 0xb08153, power: 2.08, fill: 1.04, altitude: .84, glow: 1.0, stars: 0, night: false },
  { p: .52, name: 'Golden hour', az: -1.15, sky: 0x277fc4, horizon: 0xffc182, fog: 0xbaac9d, dust: 0xcf985b, sun: 0xffdfaa, ambient: 0xc0ddff, ground: 0xa66d48, power: 2.05, fill: .94, altitude: .28, glow: 1.0, stars: 0, night: false },
  { p: .61, name: 'Blue hour', az: -1.55, sky: 0x233875, horizon: 0xde92a6, fog: 0x6e7ba5, dust: 0xb98b6e, sun: 0xffa580, ambient: 0x9abcfb, ground: 0x78657c, power: .77, fill: .97, altitude: .12, glow: .36, stars: .18, night: false },
  { p: .67, name: 'Night', az: -1.85, sky: 0x111936, horizon: 0x35476c, fog: 0x35465d, dust: 0x9b826d, sun: 0xb3cffd, ambient: 0xb3d0fd, ground: 0x7a7b91, power: .31, fill: .54, altitude: .58, glow: .13, stars: .70, night: true },
  { p: .93, name: 'Night', az: .85, sky: 0x111936, horizon: 0x35476c, fog: 0x35465d, dust: 0x9b826d, sun: 0xb3cffd, ambient: 0xb3d0fd, ground: 0x7a7b91, power: .31, fill: .54, altitude: .64, glow: .13, stars: .70, night: true },
  { p: .97, name: 'Dawn', az: 1.45, sky: 0x233875, horizon: 0xde92a6, fog: 0x6e7ba5, dust: 0xb98b6e, sun: 0xffa580, ambient: 0x9abcfb, ground: 0x78657c, power: .82, fill: .94, altitude: .12, glow: .42, stars: .12, night: false },
  { p: 1.0, name: 'Sunrise', az: 1.25, sky: 0x277fc4, horizon: 0xffc182, fog: 0xbaac9d, dust: 0xcf985b, sun: 0xffdfaa, ambient: 0xc0ddff, ground: 0xa66d48, power: 1.85, fill: .94, altitude: .22, glow: 1.0, stars: 0, night: false }
];

export const lighting = [
  { name: 'Golden hour', sky: 0x277fc4, horizon: 0xffc182, fog: 0xbaac9d, dust: 0xcf985b, sun: 0xffdfaa, ambient: 0xc0ddff, ground: 0xa66d48, power: 2.12, fill: .94, altitude: .39 },
  { name: 'Daylight', sky: 0x258fd3, horizon: 0xc9e9f4, fog: 0xbacbd3, dust: 0xdab678, sun: 0xffefcf, ambient: 0xd4edff, ground: 0xb08153, power: 2.04, fill: 1.02, altitude: .74 },
  { name: 'Blue hour', sky: 0x233875, horizon: 0xde92a6, fog: 0x6e7ba5, dust: 0xb98b6e, sun: 0xffa580, ambient: 0x9abcfb, ground: 0x78657c, power: .77, fill: .97, altitude: .14 },
  { name: 'Night', sky: 0x111936, horizon: 0x35476c, fog: 0x35465d, dust: 0x9b826d, sun: 0xb3cffd, ambient: 0xb3d0fd, ground: 0x7a7b91, power: .31, fill: .54, altitude: .67, night: true }
];

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// The procedural surface textures depend on nothing downloaded, so the game paints them while the
// campus data is still on its way (see game.js) and hands them to World.
export function prepareSurfaces() {
  return { texture: groundTexture(), textures: makeTextures(8) };
}

function groundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rng = random(81);
  const image = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = (y * 256 + x) * 4;
    const warp = x / 256 * Math.PI * 2, weft = y / 256 * Math.PI * 2;
    const grain = Math.floor(224 + 19 * rng() + 3 * Math.sin(2 * warp + weft) + 2 * Math.cos(warp - 3 * weft));
    image.data.set([grain, grain - 1, grain - 3, 255], i);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function buildSky(scene) {
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new T.Color() }, horizon: { value: new T.Color() },
      sun: { value: new T.Color() }, direction: { value: new T.Vector3() }, glow: { value: 1 }, stars: { value: 0 }
    },
    vertexShader: `
      varying vec3 vSky;
      void main() { vSky = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      varying vec3 vSky;
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sun;
      uniform vec3 direction;
      uniform float glow;
      uniform float stars;
      float cloudNoise(vec2 p) {
        vec2 f = fract(p);
        vec2 i = floor(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        vec4 n = fract(sin(vec4(dot(i, vec2(13.13, 71.7)),
          dot(i+vec2(1.0,0.0), vec2(13.13,71.7)),
          dot(i+vec2(0.0,1.0), vec2(13.13,71.7)),
          dot(i+vec2(1.0,1.0), vec2(13.13,71.7)))) * 4375.854);
        return mix(mix(n.x,n.y,u.x),mix(n.z,n.w,u.x),u.y);
      }
      void main() {
        vec3 dir = normalize(vSky);
        float blend = pow(clamp(dir.y * 1.65, 0.0, 1.0), 0.52);
        float d = max(0.0, dot(dir, direction));
        vec3 c = mix(horizon, top, blend);
        vec2 clouds = dir.xz / max(0.15, dir.y + 0.14) * vec2(2.6, 6.0);
        float streak = cloudNoise(clouds) * .78 + cloudNoise(clouds * 2.7) * .22;
        float veil = smoothstep(.63, .82, streak) * smoothstep(.07, .34, dir.y);
        c = mix(c, mix(horizon, sun, .65), veil * .32 * glow);
        c += sun * (pow(d, 28.0) * 0.18 + pow(d, 300.0) * 0.26) * glow;
        c = mix(c, sun * 1.37, smoothstep(0.99979, 0.99995, d) * glow);
        vec2 sphere = vec2(atan(dir.x, dir.z), asin(dir.y)) * 112.0;
        vec2 cell = floor(sphere);
        float hash = fract(sin(dot(cell, vec2(127.19, 311.77))) * 14375.733);
        float star = step(.982, hash) * (1.0 - smoothstep(.055, .16, length(fract(sphere) - .5)));
        c += vec3(.62,.74,.98) * star * smoothstep(.08,.28,dir.y) * stars;
        gl_FragColor = vec4(c, 1.0);
        #include <encodings_fragment>
      }
    `
  });
  const sky = new T.Mesh(new T.SphereGeometry(3900, 32, 16), material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

function shapeOf(rings) {
  const [outer, ...holes] = rings;
  const shape = new T.Shape(outer.map(([x, z]) => new T.Vector2(x, -z)));
  shape.holes = holes.map(ring => new T.Path(ring.map(([x, z]) => new T.Vector2(x, -z))));
  return shape;
}

function horizontal(rings, y) {
  const geometry = new T.ShapeGeometry(shapeOf(rings));
  geometry.rotateX(-Math.PI / 2).translate(0, y, 0);
  return geometry;
}

class Batches {
  constructor(scene, cell = 220) {
    this.scene = scene;
    this.cell = cell;
    this.groups = new Map();
  }

  add(geometry, material, x = 0, z = 0, shadow = false) {
    if (!geometry) return;
    const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry;
    const key = [material.uuid, shadow, Math.floor(x / this.cell), Math.floor(z / this.cell)].join(':');
    if (!this.groups.has(key)) this.groups.set(key, { material, shadow, geometry: [] });
    this.groups.get(key).geometry.push(nonIndexed);
    if (nonIndexed !== geometry) geometry.dispose();
  }

  flush() {
    for (const batch of this.groups.values()) {
      const length = batch.geometry.reduce((total, geo) => total + geo.attributes.position.count * 3, 0);
      const pos = new Float32Array(length), nor = new Float32Array(length), uv = new Float32Array(length / 3 * 2);
      let offset = 0;
      for (const geo of batch.geometry) {
        const local = geo.attributes.position.array;
        const normals = geo.attributes.normal.array;
        pos.set(local, offset);
        nor.set(normals, offset);
        for (let i = 0; i < local.length; i += 3) {
          uv[(i + offset) / 3 * 2] = (local[i] + local[i + 1] * .7) / 11;
          uv[(i + offset) / 3 * 2 + 1] = (local[i + 2] + local[i + 1] * .4) / 11;
        }
        offset += local.length;
        geo.dispose();
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const mesh = new T.Mesh(geo, batch.material);
      mesh.castShadow = batch.shadow;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    this.groups.clear();
  }
}

function strip(points, width, y, closed = false) {
  if (points.length < 2) return null;
  const p = closed ? points.slice(0, -1) : points;
  if (p.length < 2) return null;
  const vertices = [], indices = [];
  function side(a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    return [-dz / len, dx / len];
  }
  for (let i = 0; i < p.length; i++) {
    const pt = p[i];
    const a = i > 0 ? side(p[i - 1], pt) : closed ? side(p.at(-1), pt) : side(pt, p[1]);
    const b = i < p.length - 1 ? side(pt, p[i + 1]) : closed ? side(pt, p[0]) : a;
    const nx = a[0] + b[0], nz = a[1] + b[1], length = Math.hypot(nx, nz) || 1;
    const dot = Math.max(.57, (nx * b[0] + nz * b[1]) / length);
    const dx = nx / length * width / (2 * dot), dz = nz / length * width / (2 * dot);
    vertices.push(pt[0] + dx, y, pt[1] + dz, pt[0] - dx, y, pt[1] - dz);
    if (i || closed) {
      const q = ((i + p.length - 1) % p.length) * 2, j = i * 2;
      indices.push(q, j, q + 1, q + 1, j, j + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function pavement(campus, batches, textures) {
  // Bias the shallow surface layers apart in the depth buffer at chase-camera angles.
  const pavementMaterial = (color, depth, map, roughness = .94) => paint(color, {
    map, roughness, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -depth, polygonOffsetUnits: -depth
  });
  const asphalt = pavementMaterial(0x5d6164, 4, textures.asphalt, .88);
  const paving = pavementMaterial(0xcf9a76, 4, textures.pavers);
  const track = pavementMaterial(0xc08a58, 4, textures.sand);
  const verge = pavementMaterial(0xb89470, 2, textures.sand);
  const marking = pavementMaterial(0xf2efe4, 6, null, .7);
  for (const road of campus.roads) {
    const { points, width, closed, path, type } = road;
    const [x0, z0] = points[Math.floor(points.length / 2)];
    const roadY = path ? .061 : .076;
    batches.add(strip(points, width + (path ? .4 : .9), roadY - .012, closed), verge, x0, z0);
    batches.add(strip(points, width, roadY, closed), path ? paving : type === 'track' ? track : asphalt, x0, z0);
    // Main paved roads only. The dashed line makes the wider roads legible at ground level.
    if (path || width < 6.5 || type === 'track' || closed) continue;
    let travelled = 0, next = 7;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      while (next + 2 < travelled + length) {
        const start = Math.max(0, (next - travelled) / length), end = (next + 2 - travelled) / length;
        const x = a[0] + dx * start, z = a[1] + dz * start;
        const shape = strip([[x, z], [a[0] + dx * end, a[1] + dz * end]], .14, .092);
        if (shape) batches.add(shape, marking, x, z);
        next += 7;
      }
      travelled += length;
    }
  }
}

function roadEdges(campus, batches) {
  const paintedEdge = paint(0xf3efe2, {
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6
  });
  const curb = paint(0xddad7b, {
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5
  });
  for (const segment of campus.segments) {
    const { a, b, length, road } = segment;
    if (!road.drive || road.width < 3.5 || length < .55 || road.type === 'track') continue;
    const xForward = (b[0] - a[0]) / length, zForward = (b[1] - a[1]) / length;
    const steps = Math.ceil(length / 5.5);
    for (const side of [-1, 1]) {
      const edge = road.width / 2 - .42;
      const start = [a[0] - zForward * side * edge, a[1] + xForward * side * edge];
      for (let step = 0; step < steps; step++) {
        const startT = step / steps * length, endT = (step + 1) / steps * length;
        const points = [
          [start[0] + xForward * startT, start[1] + zForward * startT],
          [start[0] + xForward * endT, start[1] + zForward * endT]
        ];
        const x = (points[0][0] + points[1][0]) / 2, z = (points[0][1] + points[1][1]) / 2;
        if (campus.roadGrid.at(x, z).some(other => other.road !== road && other.road.drive &&
          closestOnSegment(x, z, other.a, other.b).d < other.road.width / 2 + .24)) continue;
        batches.add(strip(points, road.width >= 6.2 ? .13 : .16, .091), road.width >= 6.2 ? paintedEdge : curb, x, z);
      }
    }
  }
}

function terrain(scene, campus, batches, textures) {
  const { sand: texture, grass, asphalt } = textures;
  const ground = paint(0xc5a480, { map: texture });
  const plane = new T.PlaneGeometry(8400, 8400);
  plane.rotateX(-Math.PI / 2);
  const uv = plane.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 490, uv.getY(i) * 490);
  const sand = new T.Mesh(plane, ground);
  sand.receiveShadow = true;
  scene.add(sand);
  const campusGround = paint(0xd1a16b, { map: texture });
  const lawn = paint(0x5f8f45, { map: grass });
  const pitch = paint(0x4a8a4a, { map: grass });
  const park = paint(0x6f9147, { map: grass });
  const scrub = paint(0xa59157, { map: texture });
  const forest = paint(0x4f7444, { map: grass });
  const lot = paint(0x5a6064, { map: asphalt });
  const tennis = paint(0x387aba, { map: texture });
  const basket = paint(0xbe624a, { map: texture });
  const volley = paint(0x2c8990, { map: texture });
  const skate = paint(0xcb8a64, { map: texture });
  for (const { rings } of campus.boundaries) batches.add(horizontal(rings, .012), campusGround, ...rings[0][0]);
  for (const { rings, props } of campus.greens) {
    const cover = { pitch, grass: lawn, scrub, forest };
    batches.add(horizontal(rings, .026), cover[props.g] || lawn, ...rings[0][0]);
  }
  for (const { rings, props } of campus.areas) {
    let material;
    const name = props.name || '';
    if (props.area_type === 'parking' || props.area_type === 'bicycle_parking') material = lot;
    else if (props.sport === 'skateboard') material = skate;
    else if (/Tennis/.test(name)) material = tennis;
    else if (/Basketball/.test(name)) material = basket;
    else if (/Volleyball/.test(name)) material = volley;
    else if (props.area_type === 'pitch') material = pitch;
    else if (['park', 'garden', 'grassland', 'plant_nursery'].includes(props.area_type)) material = park;
    if (material) batches.add(horizontal(rings, .034), material, ...rings[0][0]);
  }
  return ground;
}

function surfaceFrame(ring) {
  let longest = 0, ux = 1, uz = 0;
  for (let i = 1; i < ring.length; i++) {
    const dx = ring[i][0] - ring[i - 1][0], dz = ring[i][1] - ring[i - 1][1];
    const length = Math.hypot(dx, dz);
    if (length > longest) {
      longest = length;
      ux = dx / length;
      uz = dz / length;
    }
  }
  const [u0, v0, u1, v1] = extent(ring.map(([x, z]) => [x * ux + z * uz, -x * uz + z * ux]));
  return {
    length: u1 - u0, width: v1 - v0,
    at(u, v) {
      const a = u0 + (u1 - u0) * u;
      const b = v0 + (v1 - v0) * v;
      return [a * ux - b * uz, a * uz + b * ux];
    }
  };
}

function sportsSurfaceDetails(campus, batches) {
  const linePaint = paint(0xfff0cc, { side: T.DoubleSide });
  const lanePaint = paint(0xffe0b4, { side: T.DoubleSide });
  const trackPaint = paint(0xb95845);
  const cricketStrip = paint(0xcf9e61);
  const courtSports = /Football|Hockey|Basketball|Tennis|Volleyball/;
  for (const { rings, props } of campus.areas) {
    const [ring] = rings;
    const [x, z] = ring[0];
    const name = props.name || '';
    if (props.area_type === 'track') {
      const [cx, cz] = surfaceFrame(ring).at(.5, .5);
      const inset = meters => ring.map(([px, pz]) => {
        const dx = cx - px, dz = cz - pz;
        const d = Math.hypot(dx, dz) || 1;
        return [px + dx / d * meters, pz + dz / d * meters];
      });
      batches.add(horizontal([ring, inset(8.1)], .047), trackPaint, x, z);
      for (let lane = 1; lane <= 6; lane++) {
        batches.add(strip(inset(lane * 1.12), .075, .057, true), lanePaint, x, z);
      }
      continue;
    }
    if (props.area_type !== 'pitch') continue;
    const frame = surfaceFrame(ring);
    const outline = (left, top, right, bottom) => [
      [left, top], [right, top], [right, bottom], [left, bottom], [left, top]
    ].map(point => frame.at(...point));
    const draw = (points, loop = false) => {
      if (points.every(([px, pz]) => pointInPolygon(px, pz, rings))) {
        batches.add(strip(points, frame.length > 45 ? .14 : .083, .050, loop), linePaint, x, z);
      }
    };
    if (props.sport === 'skateboard') continue;
    if (/Cricket Ground/.test(name)) {
      const halfLength = Math.min(.16, 10 / frame.length), halfWidth = Math.min(.09, 1.55 / frame.width);
      const wicket = outline(.5 - halfLength, .5 - halfWidth, .5 + halfLength, .5 + halfWidth);
      if (wicket.every(([px, pz]) => pointInPolygon(px, pz, rings))) {
        batches.add(horizontal([wicket], .042), cricketStrip, x, z);
      }
      continue;
    }
    if (!courtSports.test(name)) continue;
    draw(outline(.10, .12, .90, .88), true);
    draw([frame.at(.5, .12), frame.at(.5, .88)]);
    if (/Tennis/.test(name)) {
      for (const side of [.23, .77]) draw([frame.at(.10, side), frame.at(.90, side)]);
      for (const end of [.30, .70]) draw([frame.at(end, .23), frame.at(end, .77)]);
      draw([frame.at(.30, .50), frame.at(.70, .50)]);
    } else if (/Volleyball/.test(name)) {
      for (const end of [.36, .64]) draw([frame.at(end, .12), frame.at(end, .88)]);
    } else {
      const radius = Math.min(frame.width * .16, frame.length * .12, 8);
      const circle = Array.from({ length: 33 }, (_, step) => {
        const theta = step / 32 * Math.PI * 2;
        return frame.at(.5 + Math.cos(theta) * radius / frame.length, .5 + Math.sin(theta) * radius / frame.width);
      });
      circle[circle.length - 1] = circle[0];
      draw(circle, true);
      for (const [left, right] of [[.10, .24], [.76, .90]]) draw(outline(left, .28, right, .72), true);
    }
  }
}

function crossingSurfaces(campus, batches) {
  const stone = paint(0xe2bd91, {
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6
  });
  for (const [x, z] of campus.crossings) {
    const match = campus.nearest(x, z, 'car');
    if (!match || match.d > match.segment.road.width / 2 + 2) continue;
    const { a, b, length, road } = match.segment;
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    const angle = Math.atan2(-dz, dx);
    const crossing = boxGeometry.clone().scale(2.6, .016, road.width * .92)
      .rotateY(angle).translate(match.x, .091, match.z);
    batches.add(crossing, stone, match.x, match.z);
  }
}

function plainBuildings(campus, batches, replaced, texture) {
  const wall = [0xcc9970, 0xc18562, 0xd8ad7a, 0xc48271, 0xe0b582].map(color => paint(color, { map: texture }));
  const roof = paint(0xe2d2b3, { map: texture });
  const foundation = paint(0x9b5f44, { map: texture });
  const windows = paint(0x364f5e, { roughness: .64 });
  const rng = random(44);
  for (const { rings, props } of campus.buildings) {
    if (replaced.has(String(props.osm_id))) continue;
    const first = rings[0][0];
    const floors = Math.max(1, Number.parseFloat(props.levels) || (['academic', 'hostel'].includes(props.category) ? 3 : 1));
    const area = extent(rings[0]);
    const width = Math.min(area[2] - area[0], area[3] - area[1]);
    const height = Math.min(54, Number.parseFloat(props.height) || (width <= 4 ? 2.3 : 1.2 + floors * 3.05));
    const shape = shapeOf(rings);
    const walls = new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, steps: 1, curveSegments: 1 });
    walls.rotateX(-Math.PI / 2);
    batches.add(walls, wall[Math.floor(rng() * wall.length)], ...first, true);
    batches.add(horizontal(rings, height + .035), roof, ...first);
    const ring = rings[0];
    if (height <= 4 || width < 5) continue;
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 4.1) continue;
      const angle = Math.atan2(-dz, dx);
      const count = Math.floor(length / 3.4), levels = Math.min(8, Math.ceil(floors));
      const sill = boxGeometry.clone().scale(length, .18, .20).rotateY(angle)
        .translate((a[0] + b[0]) / 2, .75, (a[1] + b[1]) / 2);
      batches.add(sill, foundation, ...first);
      for (let n = 0; n < count; n++) {
        const t = (n + .5) / count, x = a[0] + dx * t, z = a[1] + dz * t;
        for (let level = 0; level < levels; level++) {
          const y = (level + .52) * height / levels;
          const glazing = boxGeometry.clone().scale(1.05, Math.min(1.25, height / levels * .48), .15)
            .rotateY(angle).translate(x, y, z);
          batches.add(glazing, windows, ...first);
        }
      }
    }
  }
}

// One imported model as a group of meshes at its place on the map (no facade detail yet).
function modelGroup(model, binary, materials, entranceGlass) {
  const group = new T.Group();
  const [x, z] = project([model.lng, model.lat]);
  group.position.set(x, .012, z);
  group.name = model.name || model.id;
  const building = isBuildingModel(model.id);
  for (const mesh of model.meshes) {
    const { style, count, wide, length } = mesh;
    const key = style.join(':');
    let material = materials.get(key);
    if (building && !style[4] && new T.Color(style[0]).getHSL({}, T.SRGBColorSpace).l < .15) material = entranceGlass;
    if (!material) {
      const [color, roughness, metalness, side, emissive, emissiveIntensity] = style;
      const finish = new T.Color(color);
      const hsl = finish.getHSL({}, T.SRGBColorSpace);
      if (hsl.s > .06 && hsl.l > .21 && hsl.l < .91) {
        finish.setHSL(hsl.h, Math.min(.88, hsl.s * 1.19), hsl.l, T.SRGBColorSpace);
      }
      material = paint(finish, { roughness, metalness: metalness * .43, side, emissive, emissiveIntensity });
      materials.set(key, material);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(binary, mesh.position, count * 3), 3));
    geometry.setAttribute('normal', new T.BufferAttribute(new Int8Array(binary, mesh.normal, count * 3), 3, true));
    const index = wide ? new Uint32Array(binary, mesh.index, length) : new Uint16Array(binary, mesh.index, length);
    geometry.setIndex(new T.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    const object = new T.Mesh(geometry, material);
    object.castShadow = true;
    object.receiveShadow = true;
    group.add(object);
  }
  return group;
}

// Pure black parts of building models are door and entrance openings; render them as dark glazing.
const entranceGlassMaterial = () => paint(0x26343e, { roughness: .22, metalness: .35 });

function addModels(scene, data, binary, facades, facadePlans) {
  const materials = new Map();
  const byBuilding = new Map();
  byBuilding.models = [];
  const entranceGlass = entranceGlassMaterial();
  for (const model of data) {
    if (model.id === 'shamiyana-3d') continue;
    const group = modelGroup(model, binary, materials, entranceGlass);
    if (isBuildingModel(model.id)) detailFacades(group, model.id, facades, facadePlans);
    scene.add(group);
    byBuilding.models.push(group);
    for (const rid of model.replaces || []) byBuilding.set(String(rid), group);
  }
  return byBuilding;
}

// The facade plan of every model (see planFacades), for scripts/facades.mjs and the tests.
export function planModelFacades(data, binary) {
  const materials = new Map(), entranceGlass = entranceGlassMaterial(), plans = {};
  for (const model of data) {
    if (model.id === 'shamiyana-3d' || !isBuildingModel(model.id)) continue;
    plans[model.id] = planFacades(modelGroup(model, binary, materials, entranceGlass), model.id);
  }
  return plans;
}

function checkpoint() {
  const marker = new T.Group();
  const color = 0xffdf68;
  const ringMat = new T.MeshBasicMaterial({ color, transparent: true, opacity: .93, side: T.DoubleSide });
  const ring = new T.Mesh(new T.RingGeometry(2.2, 2.36, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  const aura = new T.Mesh(new T.CircleGeometry(2.2, 48), new T.MeshBasicMaterial({ color, transparent: true, opacity: .14, depthWrite: false }));
  aura.rotation.x = -Math.PI / 2;
  const diamond = new T.Mesh(new T.OctahedronGeometry(.70), new T.MeshBasicMaterial({ color }));
  const beam = new T.Mesh(new T.CylinderGeometry(.40, 1.45, 12, 24, 1, true), new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 v; void main(){gl_FragColor=vec4(1.,.72,.12,(1.-v.y)*(1.-v.y)*.15);}'
  }));
  beam.position.y = 6;
  marker.add(ring, aura, diamond, beam);
  marker.visible = false;
  return { node: marker, diamond, ring, aura };
}

// Static scenery the distance culler may hide: each object small enough to drop as a whole, found by
// opening up campus-wide containers (up to two levels). Instanced meshes manage themselves.
function collectCullables(objects) {
  const list = [], box = new T.Box3(), sphere = new T.Sphere();
  const visit = (object, depth) => {
    if (object.isInstancedMesh || object.isLight || object.isCamera || !object.visible) return;
    box.setFromObject(object);
    if (box.isEmpty()) return;
    box.getBoundingSphere(sphere);
    if (sphere.radius <= 450) {
      list.push({ object, x: sphere.center.x, z: sphere.center.z, radius: sphere.radius, near: true });
      return;
    }
    if (depth < 2 && !object.isMesh) for (const child of object.children) visit(child, depth + 1);
  };
  for (const object of objects) visit(object, 0);
  return list;
}

export class World {
  constructor(canvas, context, campus, models, binary, { facadePlans = null, surfaces = null } = {}) {
    this.campus = campus;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0xbaac9d, .00129);
    this.camera = new T.PerspectiveCamera(60, 1, .14, 4200);
    const coarse = lowPower;
    this.renderer = new T.WebGLRenderer({ canvas, context, antialias: true, powerPreference: 'high-performance' });
    // Resolution adapts to the frame rate (see adapt()): phones start a little lower and climb if they keep up.
    const dpr = devicePixelRatio || 1;
    this.quality = {
      max: Math.min(dpr, 1.75), min: Math.min(dpr, coarse ? .6 : .75),
      ceiling: Infinity, sum: 0, frames: 0, calm: 0, patience: 0
    };
    this.pixelRatio = Math.min(this.quality.max, coarse ? 1.25 : this.quality.max);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputEncoding = T.sRGBEncoding;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.sky = buildSky(this.scene);
    this.sun = new T.DirectionalLight(0xffffff, 1.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const camera = this.sun.shadow.camera;
    Object.assign(camera, { left: -54, right: 54, top: 54, bottom: -54, near: 10, far: 240 });
    camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = .27;
    this.sun.shadow.bias = -.0003;
    this.hemi = new T.HemisphereLight(0xf1f5ff, 0x9d7c56, 1.1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    // Phones get a shorter draw distance hidden in a slightly denser desert haze (see cullByDistance()).
    this.drawDistance = 1300;
    const before = new Set(this.scene.children);
    const anisotropy = Math.min(8, this.renderer.capabilities?.getMaxAnisotropy?.() || 4);
    const { texture, textures } = surfaces || prepareSurfaces();
    for (const surface of Object.values(textures)) surface.anisotropy = anisotropy;
    // Bigger cells mean fewer, larger ground and road meshes: fewer draw calls for a phone.
    const batches = new Batches(this.scene, coarse ? 420 : 360);
    this.ground = terrain(this.scene, campus, batches, textures);
    pavement(campus, batches, textures);
    this.roadside = buildRoadside(this.scene, campus, batches, textures);
    roadEdges(campus, batches);
    sportsSurfaceDetails(campus, batches);
    crossingSurfaces(campus, batches);
    const replaced = new Set([...models.flatMap(model => model.replaces), ...SHAMIYANA_STORE_IDS, ...OPEN_VENUE_IDS]);
    plainBuildings(campus, batches, replaced, texture);
    this.boundary = buildBoundary(this.scene, campus, batches, texture);
    batches.flush();
    this.facades = facadeMaterials();
    this.modelByBuilding = addModels(this.scene, models, binary, this.facades, facadePlans);
    // Buildings near each other share a palette: one mesh per material per 250 m cell.
    mergeModelsByCell(this.scene, this.modelByBuilding.models, 250);
    this.openVenues = buildOpenVenues(this.scene, campus, texture);
    if (this.openVenues?.root) flattenByMaterial(this.openVenues.root);
    this.portals = buildPortalMarkers(this.scene, campus);
    // 90 door markers in two materials: two draw calls instead of 90.
    if (this.portals) flattenByMaterial(this.portals);
    const statics = this.scene.children.filter(child => !before.has(child));
    this.cullables = collectCullables(statics);
    // The campus itself never moves: compute its matrices once instead of for ~5,000 objects every frame.
    for (const root of statics) {
      root.updateMatrixWorld(true);
      root.traverse(node => { node.matrixAutoUpdate = false; });
    }
    this.cullAt = new T.Vector3(Infinity, 0, Infinity);
    // Scenery too far from the start to be seen there is built just after the game opens, one piece a
    // frame (finishBuilding()), so the opening screen comes up sooner.
    let shamiyana = null;
    this.deferred = [() => {
      // In three steps, hidden until done: the diner's ~1,100 parts are drawn one by one until merged.
      const before = new Set(this.scene.children);
      this.shamiyana = buildShamiyana(this.scene, campus, texture);
      // Its small fittings (most of its 450k triangles) go in a separate layer that is only drawn up close.
      const fittings = splitDetail(this.shamiyana.root, .9);
      shamiyana = { fittings, added: this.scene.children.filter(child => !before.has(child)) };
      for (const root of shamiyana.added) root.visible = false;
    }, () => {
      // The diner is built from ~1,100 small static parts; bake them into one mesh per material.
      flattenByMaterial(this.shamiyana.root);
    }, () => {
      flattenByMaterial(shamiyana.fittings);
      shamiyana.fittings.userData.cullDistance = 340;
      // From further away the diner is a speck in the haze, yet still ~100 draw calls.
      this.shamiyana.root.userData.cullDistance = 650;
      this.shamiyana.setNight?.(this.night);
      for (const root of shamiyana.added) root.visible = true;
      return shamiyana.added;
    }];
    this.interiors = new BuildingInteriorManager(this.scene, texture);
    this.vegetation = buildVegetation(this.scene, campus, this.roadside.spots);
    this.marker = checkpoint();
    this.headlight = new T.SpotLight(0xffe4bd, 0, 65, .46, .54, 1.08);
    this.pool = new T.PointLight(0xffc28a, 0, 34, 1.24);
    this.indoorLight = new T.PointLight(0xfff1d6, 0, 56, 1.0);
    this.litPlaces = campus.places.filter(place => /tapri|shamiyana|neem cafe|fresh and green|satvik|mess|fountain|skatepark/i.test(place.name))
      .map(place => project([place.lng, place.lat]));
    this.scene.add(this.marker.node, this.headlight, this.headlight.target, this.pool, this.indoorLight);
    this.shadowAt = new T.Vector3(Infinity, 0, Infinity);
    this._sunDirLast = new T.Vector3();
    this._c0 = new T.Color();
    this._c1 = new T.Color();
    this.cameraTarget = new T.Vector3();
    this.look = new T.Vector3();
    this.temp = new T.Vector3();
    this.chaseYaw = null;
    this.chaseDistance = null;
    this.baseFov = 60;
    this.setLight(0);
    this.resize();
  }

  // Build the next piece of deferred scenery (see this.deferred). Returns true while any is left.
  finishBuilding() {
    const task = this.deferred.shift();
    if (!task) return false;
    const added = task();
    if (!added) return true;
    this.cullables.push(...collectCullables(added));
    for (const root of added) {
      root.updateMatrixWorld(true);
      root.traverse(node => { node.matrixAutoUpdate = false; });
    }
    // Cull the new pieces on the next frame, and compile their materials now rather than on first sight.
    this.cullAt.set(Infinity, 0, Infinity);
    try { this.renderer.compile(this.scene, this.camera); } catch {}
    return this.deferred.length > 0;
  }

  resize() {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.baseFov = width / height < 1 ? 67 : 60;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  // Dynamic resolution. Called with each played frame's duration (ms). Drops resolution quickly when the
  // frame rate sags, and only tries a higher one again after several smooth seconds, never above a level
  // that already proved too slow, so it settles instead of oscillating.
  adapt(ms) {
    const q = this.quality;
    q.sum += Math.min(ms, 100);
    q.frames++;
    if (q.sum < 1000) return;
    const average = q.sum / q.frames;
    q.sum = q.frames = 0;
    let next = this.pixelRatio;
    // Aim for 60 fps: an average much above 16.7 ms means frames are being missed.
    if (average > 19.5 && this.pixelRatio > q.min + .01) {
      q.ceiling = this.pixelRatio;
      q.calm = q.patience = 0;
      next = Math.max(q.min, this.pixelRatio * (average > 30 ? .75 : .87));
    } else if (average < 17.6 && this.pixelRatio < Math.min(q.max, q.ceiling - .08)) {
      if (++q.calm < 3) return;
      q.calm = 0;
      next = Math.min(q.max, q.ceiling - .08, this.pixelRatio * 1.12);
    } else {
      // Smooth for a long while at the cap: a busy moment may have set it, so let it rise a little.
      if (average < 17.6 && q.ceiling < Infinity && ++q.patience > 12) { q.ceiling += .1; q.patience = 0; }
      q.calm = 0;
      return;
    }
    if (Math.abs(next - this.pixelRatio) < .02) return;
    this.pixelRatio = next;
    this.renderer.setPixelRatio(next);
    this.resize();
  }

  setLight(index) {
    const light = lighting[index];
    const direction = new T.Vector3(-.66, light.altitude, .88).normalize();
    this.sky.material.uniforms.top.value.set(light.sky);
    this.sky.material.uniforms.horizon.value.set(light.horizon);
    this.sky.material.uniforms.sun.value.set(light.sun);
    this.sky.material.uniforms.direction.value.copy(direction);
    this.night = !!light.night;
    this.shamiyana?.setNight(this.night);
    this.roadside?.setNight(this.night);
    this.facades?.setNight(this.night);
    this.openVenues?.setNight(this.night);
    this.sky.material.uniforms.glow.value = light.night ? .13 : index === 2 ? .35 : 1;
    this.sky.material.uniforms.stars.value = light.night ? .70 : 0;
    this.sunDirection = direction;
    this._sunDirLast?.copy(direction);
    this.scene.fog.color.set(light.fog);
    this.ground.color.set(light.dust);
    this.sun.color.set(light.sun);
    this.sun.intensity = light.power;
    this.hemi.color.set(light.ambient);
    this.hemi.groundColor.set(light.ground);
    this.hemi.intensity = light.fill;
    this.shadowAt.set(Infinity, 0, Infinity);
    return light.name;
  }

  setDayPhase(rawPhase) {
    const p = ((rawPhase % 1) + 1) % 1;
    let a = DAY_STOPS[0], b = DAY_STOPS[1];
    for (let i = 0; i < DAY_STOPS.length - 1; i++) {
      if (p <= DAY_STOPS[i + 1].p) { a = DAY_STOPS[i]; b = DAY_STOPS[i + 1]; break; }
    }
    const u = Math.max(0, Math.min(1, (p - a.p) / (b.p - a.p || 1)));
    const mixCol = (target, hexA, hexB) => target.copy(this._c0.set(hexA)).lerp(this._c1.set(hexB), u);
    const mixNum = (va, vb) => va + (vb - va) * u;
    const alt = mixNum(a.altitude, b.altitude), az = mixNum(a.az, b.az);
    const cosA = Math.sqrt(Math.max(.05, 1 - alt * alt));
    const direction = this.temp.set(Math.sin(az) * cosA, alt, Math.cos(az) * cosA).normalize();
    mixCol(this.sky.material.uniforms.top.value, a.sky, b.sky);
    mixCol(this.sky.material.uniforms.horizon.value, a.horizon, b.horizon);
    mixCol(this.sky.material.uniforms.sun.value, a.sun, b.sun);
    this.sky.material.uniforms.direction.value.copy(direction);
    this.sky.material.uniforms.glow.value = mixNum(a.glow, b.glow);
    this.sky.material.uniforms.stars.value = mixNum(a.stars, b.stars);
    mixCol(this.scene.fog.color, a.fog, b.fog);
    mixCol(this.ground.color, a.dust, b.dust);
    mixCol(this.sun.color, a.sun, b.sun);
    this.sun.intensity = mixNum(a.power, b.power);
    mixCol(this.hemi.color, a.ambient, b.ambient);
    mixCol(this.hemi.groundColor, a.ground, b.ground);
    this.hemi.intensity = mixNum(a.fill, b.fill);
    this.sunDirection.copy(direction);
    if (this.sunDirection.angleTo(this._sunDirLast) > .012) {
      this._sunDirLast.copy(this.sunDirection);
      this.shadowAt.set(Infinity, 0, Infinity);
    }
    const nextNight = p >= .635 && p <= .955;
    if (nextNight !== this.night) {
      this.night = nextNight;
      this.shamiyana?.setNight(this.night);
      this.roadside?.setNight(this.night);
      this.facades?.setNight(this.night);
      this.openVenues?.setNight(this.night);
    }
    return a.name;
  }

  draw(player, view, time, dt, now = false) {
    const { x, z, yaw, speed } = player;
    if (this.camera.view?.enabled) this.camera.clearViewOffset();
    const mode = view.ridingMode || player.mode;
    const first = view.type === 'first';
    const scenic = view.type === 'scenic';
    if (now || this.chaseYaw === null || mode === 'walk' || first || scenic) {
      this.chaseYaw = mode === 'walk' ? (view.walkYaw ?? yaw) : yaw;
    } else {
      const followRate = speed >= -.4 ? 3.4 + Math.min(3.4, Math.abs(speed) * .15) : 1.4;
      // Aim a little ahead of a turn so the camera looks into the corner instead of trailing behind it.
      const lead = speed >= -.4 ? (player.yawRate || 0) * .1 : 0;
      this.chaseYaw += turnTo(this.chaseYaw, yaw + lead) * (1 - Math.exp(-dt * followRate));
    }
    const cameraYaw = this.chaseYaw + (view.orbit || 0);
    const fx = Math.sin(cameraYaw), fz = -Math.cos(cameraYaw);
    const chaseSpeed = !first && !scenic && mode !== 'walk' ? Math.abs(speed) : 0;
    const targetFov = (this.baseFov || 60) + (first || scenic ? 0 : Math.min(7.5, chaseSpeed * .28));
    if (Math.abs(this.camera.fov - targetFov) > .05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    this.headlight.intensity = this.night && mode !== 'walk' ? mode === 'car' ? 4.1 : mode === 'scooter' ? 2.9 : 1.4 : 0;
    if (this.headlight.intensity) {
      const frontX = Math.sin(yaw), frontZ = -Math.cos(yaw);
      this.headlight.position.set(x + frontX, mode === 'car' ? 1.05 : .88, z + frontZ);
      this.headlight.target.position.set(x + frontX * 23, .05, z + frontZ * 23);
    }
    this.pool.intensity = 0;
    if (this.night) {
      let distance = 43;
      for (const [px, pz] of this.litPlaces) {
        const gap = Math.hypot(x - px, z - pz);
        if (gap >= distance) continue;
        distance = gap;
        this.pool.position.set(px, 4, pz);
        this.pool.intensity = 3.25;
      }
    }
    const lift = player.elevation || 0;
    const pitchOffset = view.pitch || 0;
    let cx, cy, cz, targetX, targetY, targetZ;
    if (first) {
      const eyeY = lift + (mode === 'car' ? 1.85 : 1.72);
      const lookPitch = clamp(pitchOffset, -1.45, 1.45);
      cx = x;
      cy = eyeY;
      cz = z;
      targetX = x + fx * 15 * Math.cos(lookPitch);
      targetY = eyeY - Math.sin(lookPitch) * 15;
      targetZ = z + fz * 15 * Math.cos(lookPitch);
    } else if (scenic) {
      const gap = 31;
      const zoom = view.zoom || 1;
      cx = x - fx * gap * zoom;
      cz = z - fz * gap * zoom;
      cy = lift + 19 * zoom + clamp(pitchOffset * 12, -5, 10);
      targetX = x + fx * 10;
      targetY = lift + 2.1;
      targetZ = z + fz * 10;
    } else {
    if (this.campus.activeInterior) {
      const portal = this.campus.activeInterior;
      this.indoorLight.position.set(portal.center[0], portal.height - 1.1, portal.center[1]);
      this.indoorLight.intensity = 2.6;
    } else {
      this.indoorLight.intensity = 0;
    }
    const inside = !!this.campus.activeInterior;
    const baseGap = mode === 'car' ? 6.6 : mode === 'walk' ? (inside ? 3.1 : 4.2) : mode === 'scooter' ? 5.1 : 4.9;
      const pull = mode === 'walk' ? (Math.abs(speed) > 4.2 ? .55 : 0) : Math.min(2.2, chaseSpeed * .085);
      const gap = (baseGap + pull) * (view.zoom || 1);
      const focusY = lift + (mode === 'car' ? 1.62 : mode === 'walk' ? 1.52 : 1.48);
      const baseElevation = mode === 'walk' ? (inside ? .14 : .18) : .17;
      const elevation = clamp(baseElevation + pitchOffset, -.14, inside ? .34 : 1.22);
      const cosE = Math.cos(elevation), sinE = Math.sin(elevation);
      // Pull the camera in when a wall is behind the player, then ease back out once clear.
      let reach = 1;
      if (this.campus.blocked(x - fx * gap * cosE, z - fz * gap * cosE, .28, lift)) {
        for (const candidate of [.78, .58, .42, .28]) {
          reach = candidate;
          if (!this.campus.blocked(x - fx * gap * cosE * candidate, z - fz * gap * cosE * candidate, .28, lift)) break;
        }
      }
      const wanted = gap * reach;
      if (now || this.chaseDistance == null) this.chaseDistance = wanted;
      else this.chaseDistance += (wanted - this.chaseDistance) * (1 - Math.exp(-dt * (wanted < this.chaseDistance ? 22 : 5)));
      const distance = this.chaseDistance;
      cx = x - fx * distance * cosE;
      cz = z - fz * distance * cosE;
      const ceilingCap = inside ? (this.campus.activeInterior.height - .65) : 99;
      cy = Math.min(ceilingCap, Math.max(lift + .45, focusY + distance * sinE));
      const ahead = mode === 'car' ? 2.6 + Math.min(2.0, chaseSpeed * .08) : mode === 'walk' ? 1.2 : 1.8 + Math.min(1.4, chaseSpeed * .06);
      // Look ahead less when looking down from above so the player stays framed.
      const lead = ahead * clamp(1 - (elevation - .2) * .9, .25, 1);
      targetX = x + fx * lead;
      targetY = focusY;
      targetZ = z + fz * lead;
    }
    // Chase and first-person are rigidly attached (their angles are already smoothed), so fast
    // 360° spins orbit cleanly instead of cutting across the circle. Scenic keeps its soft drift.
    const blend = now || !scenic ? 1 : 1 - Math.exp(-dt * 7.5);
    this.temp.set(cx, cy, cz);
    this.camera.position.lerp(this.temp, blend);
    this.temp.set(targetX, targetY, targetZ);
    this.cameraTarget.lerp(this.temp, blend);
    this.camera.lookAt(this.cameraTarget);
    this.sky.position.copy(this.camera.position);
    if (Math.hypot(this.shadowAt.x - x, this.shadowAt.z - z) > 18) {
      this.shadowAt.set(x, 0, z);
      this.sun.target.position.copy(this.shadowAt);
      this.sun.position.copy(this.shadowAt).addScaledVector(this.sunDirection, 125);
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.marker.node.visible) {
      const breath = Math.sin(time * 3.4) * .13;
      this.marker.diamond.position.y = 3.6 + breath * 2;
      this.marker.diamond.rotation.y = time * 1.7;
      this.marker.ring.scale.setScalar(1 + breath * .25);
      this.marker.aura.material.opacity = .13 + breath * .25;
    }
    this.camera.updateMatrixWorld();
    this.cullByDistance();
    this.vegetation.update(this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  // focusX, when given, is where the character should sit across the screen (-1 left … 1 right), so it
  // can be centred in the space the setup card leaves free. The camera's view window slides instead of
  // the camera itself, which keeps the framing identical at every card width and screen shape.
  drawPreview(player, orbit, time, focusX = null) {
    const { x, z, yaw } = player;
    const angle = yaw + orbit;
    const fx = Math.sin(angle), fz = -Math.cos(angle);
    const rx = Math.cos(angle), rz = Math.sin(angle);
    const wide = this.camera.aspect > 1.15;
    const sideShift = focusX == null && wide ? -.55 : 0;
    const width = this.renderer.domElement.width, height = this.renderer.domElement.height;
    if (focusX != null && width && height) this.camera.setViewOffset(width, height, -focusX * width / 2, 0, width, height);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    const verticalShift = wide ? 1.06 : .82;
    this.camera.position.set(x + fx * 2.55 + rx * sideShift, 1.48, z + fz * 2.55 + rz * sideShift);
    this.cameraTarget.set(x + rx * sideShift, verticalShift, z + rz * sideShift);
    this.camera.lookAt(this.cameraTarget);
    this.sky.position.copy(this.camera.position);
    if (Math.hypot(this.shadowAt.x - x, this.shadowAt.z - z) > 18) {
      this.shadowAt.set(x, 0, z);
      this.sun.target.position.copy(this.shadowAt);
      this.sun.position.copy(this.shadowAt).addScaledVector(this.sunDirection, 125);
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.marker.node.visible) {
      const breath = Math.sin(time * 3.4) * .13;
      this.marker.diamond.position.y = 3.6 + breath * 2;
      this.marker.diamond.rotation.y = time * 1.7;
    }
    this.camera.updateMatrixWorld();
    this.cullByDistance();
    this.vegetation.update(this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  // Skip static scenery beyond the draw distance (the fog has swallowed it by then). Before this, a
  // diner 900 m away was still drawn in full. Re-checked only after the camera moves a few metres.
  cullByDistance() {
    const { x, z } = this.camera.position;
    if (Math.hypot(x - this.cullAt.x, z - this.cullAt.z) < 6) return;
    this.cullAt.set(x, 0, z);
    for (const item of this.cullables) {
      const limit = item.object.userData.cullDistance || this.drawDistance;
      const show = Math.hypot(item.x - x, item.z - z) - item.radius < limit;
      if (item.near !== show) {
        item.near = show;
        item.object.visible = show && !item.object.userData.forceHidden;
      }
    }
  }

  enterBuilding(portal) {
    if (!portal) return;
    const ext = this.modelByBuilding?.get(String(portal.id));
    if (ext) {
      // A merged building can't be hidden on its own: swap its whole cell back to the separate
      // originals for as long as the player is inside, leaving this one out.
      const cell = ext.userData.mergedCell;
      if (cell) {
        cell.group.userData.forceHidden = true;
        cell.group.visible = false;
        for (const model of cell.members) model.visible = model !== ext;
      } else ext.visible = false;
      ext.userData.forceHidden = true;
    }
    this.campus.enterInterior(portal);
    this.interiors?.enter(portal);
    this.chaseDistance = null;
  }

  exitBuilding() {
    const prev = this.interiors?.exit() || this.campus.activeInterior;
    if (prev) {
      const ext = this.modelByBuilding?.get(String(prev.id));
      if (ext) {
        ext.userData.forceHidden = false;
        const cell = ext.userData.mergedCell;
        if (cell) {
          for (const model of cell.members) model.visible = false;
          cell.group.userData.forceHidden = false;
          cell.group.visible = true;
          this.cullAt.set(Infinity, 0, Infinity);
        } else ext.visible = true;
      }
    }
    this.campus.exitInterior();
    this.chaseDistance = null;
    return prev;
  }

  setMarker(point) {
    this.marker.node.visible = !!point;
    if (point) this.marker.node.position.set(point.x, .17, point.z);
  }

  screenPosition(x, y, z) {
    const vector = new T.Vector3(x, y, z);
    vector.project(this.camera);
    const canvas = this.renderer.domElement;
    if (vector.z >= 1 || Math.abs(vector.x) > .96 || Math.abs(vector.y) > .92) return null;
    return [(vector.x * .5 + .5) * canvas.clientWidth, (.5 - vector.y * .5) * canvas.clientHeight];
  }
}