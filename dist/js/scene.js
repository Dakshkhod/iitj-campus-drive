import { extent, project } from './geo.js';

const T = globalThis.THREE;
const paint = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: .94, ...options });
const boxGeometry = new T.BoxGeometry(1, 1, 1);

export const lighting = [
  { name: 'Golden hour', sky: 0x7aa8bd, horizon: 0xf9ce9e, fog: 0xb9a994, dust: 0xc9a27a, sun: 0xffe0b1, ambient: 0xdbe9f8, ground: 0x99795f, power: 1.8, fill: 1.12, altitude: .32 },
  { name: 'Daylight', sky: 0x70acda, horizon: 0xe4e1bd, fog: 0xc6c9b3, dust: 0xc8ae85, sun: 0xfff0cd, ambient: 0xe0f1ff, ground: 0xb29266, power: 2, fill: 1.15, altitude: .74 },
  { name: 'Blue hour', sky: 0x263f69, horizon: 0xba8c94, fog: 0x6a7890, dust: 0xb59e87, sun: 0xf0b69f, ambient: 0x9cbdf8, ground: 0x746a80, power: .43, fill: 1.1, altitude: .14 }
];

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function groundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rng = random(81);
  const image = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = (y * 256 + x) * 4;
    const grain = Math.floor(212 + 17 * rng() + 10 * Math.sin((x * 3 + y * 2) / 256 * Math.PI * 2));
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
      sun: { value: new T.Color() }, direction: { value: new T.Vector3() }, glow: { value: 1 }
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
      void main() {
        vec3 dir = normalize(vSky);
        float blend = pow(clamp(dir.y * 1.65, 0.0, 1.0), 0.52);
        float d = max(0.0, dot(dir, direction));
        vec3 c = mix(horizon, top, blend);
        c += sun * (pow(d, 28.0) * 0.18 + pow(d, 300.0) * 0.26) * glow;
        c = mix(c, sun * 1.37, smoothstep(0.99979, 0.99995, d) * glow);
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

function pavement(campus, batches, texture) {
  const asphalt = paint(0x555856, { map: texture, side: T.DoubleSide });
  const paving = paint(0xa69178, { map: texture, side: T.DoubleSide });
  const track = paint(0x9c805e, { map: texture, side: T.DoubleSide });
  const verge = paint(0xaa9077, { map: texture, side: T.DoubleSide });
  const marking = paint(0xeedcae, { side: T.DoubleSide });
  for (const road of campus.roads) {
    const { points, width, closed, path, type } = road;
    const [x0, z0] = points[Math.floor(points.length / 2)];
    const roadY = path ? .061 : .076;
    batches.add(strip(points, width + (path ? .19 : .70), roadY - .012, closed), verge, x0, z0);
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
        const shape = strip([[x, z], [a[0] + dx * end, a[1] + dz * end]], .11, .092);
        if (shape) batches.add(shape, marking, x, z);
        next += 9;
      }
      travelled += length;
    }
  }
}

function terrain(scene, campus, batches, texture) {
  const ground = paint(0xc5a480, { map: texture });
  const plane = new T.PlaneGeometry(8400, 8400);
  plane.rotateX(-Math.PI / 2);
  const uv = plane.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 490, uv.getY(i) * 490);
  const sand = new T.Mesh(plane, ground);
  sand.receiveShadow = true;
  scene.add(sand);
  const campusGround = paint(0xc3a179, { map: texture });
  const lawn = paint(0x7d8e55, { map: texture });
  const pitch = paint(0x7e9163, { map: texture });
  const park = paint(0x8f955d, { map: texture });
  const lot = paint(0x7e7b71, { map: texture });
  const court = paint(0xa68568, { map: texture });
  for (const { rings } of campus.boundaries) batches.add(horizontal(rings, .012), campusGround, ...rings[0][0]);
  for (const { rings, props } of campus.greens) {
    batches.add(horizontal(rings, .026), props.g === 'pitch' ? pitch : lawn, ...rings[0][0]);
  }
  for (const { rings, props } of campus.areas) {
    let material;
    if (props.area_type === 'parking' || props.area_type === 'bicycle_parking') material = lot;
    else if (props.area_type === 'track' || /Court|Volleyball/.test(props.name || '')) material = court;
    else if (['park', 'garden', 'grassland', 'plant_nursery'].includes(props.area_type)) material = park;
    if (material) batches.add(horizontal(rings, .034), material, ...rings[0][0]);
  }
  return ground;
}

function plainBuildings(campus, batches, replaced, texture) {
  const wall = [0xba9372, 0xb18f70, 0xc7aa88, 0xad8571, 0xcab095].map(color => paint(color, { map: texture }));
  const roof = paint(0xcec1a8, { map: texture });
  const foundation = paint(0x9b785d, { map: texture });
  const windows = paint(0x515e57, { roughness: .74 });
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

function addModels(scene, data, binary) {
  const materials = new Map();
  for (const model of data) {
    const group = new T.Group();
    const [x, z] = project([model.lng, model.lat]);
    group.position.set(x, .012, z);
    group.name = model.name || model.id;
    for (const mesh of model.meshes) {
      const { style, count, wide, length } = mesh;
      const key = style.join(':');
      let material = materials.get(key);
      if (!material) {
        const [color, roughness, metalness, side, emissive, emissiveIntensity] = style;
        material = paint(color, { roughness, metalness: metalness * .43, side, emissive, emissiveIntensity });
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
    scene.add(group);
  }
}

function vegetation(scene, campus) {
  const rng = random(442);
  const full = [], shrubs = [];
  for (const [name, result] of [['full', full], ['bush', shrubs]]) {
    const coords = campus.trees[name];
    for (let i = 0; i < coords.length; i += 2) {
      const [x, z] = project([coords[i], coords[i + 1]]);
      if (campus.surface(x, z).name === 'DESERT' && !campus.blocked(x, z, .8)) result.push([x, z, rng()]);
    }
  }
  const leaves = paint(0xffffff, { flatShading: true });
  const litter = paint(0xffffff, { flatShading: true });
  const bark = paint(0x805e42);
  const crownGeo = new T.IcosahedronGeometry(1, 1);
  const twigGeo = new T.CylinderGeometry(.10, .17, 1, 6);
  const shrubGeo = new T.IcosahedronGeometry(1, 0);
  const bins = new Map();
  const put = (points, name) => {
    for (const point of points) {
      const [x, z] = point;
      const key = Math.floor(x / 170) + ',' + Math.floor(z / 170);
      if (!bins.has(key)) bins.set(key, { full: [], shrubs: [] });
      bins.get(key)[name].push(point);
    }
  };
  put(full, 'full');
  put(shrubs, 'shrubs');
  const dummy = new T.Object3D();
  const greens = [0x728751, 0x526c47, 0x839352, 0x607744, 0x6d7f48].map(c => new T.Color(c));
  const set = (mesh, i, x, y, z, yaw, sx, sy, sz, color) => {
    dummy.position.set(x, y, z);
    dummy.rotation.y = yaw;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (color) mesh.setColorAt(i, color);
  };
  for (const bin of bins.values()) {
    if (bin.full.length) {
      const trunks = new T.InstancedMesh(twigGeo, bark, bin.full.length);
      const crowns = new T.InstancedMesh(crownGeo, leaves, bin.full.length * 2);
      bin.full.forEach(([x, z, seed], i) => {
        const height = 2.8 + seed * 3;
        const yaw = seed * 6.28;
        const color = greens[Math.floor(seed * greens.length)];
        set(trunks, i, x, height * .33, z, yaw, 1 + seed, height * .66, 1 + seed);
        set(crowns, i * 2, x, height * .74, z, yaw, height * .44, height * .33, height * .39, color);
        set(crowns, i * 2 + 1, x + Math.sin(yaw) * height * .25, height * .62, z + Math.cos(yaw) * height * .24,
          yaw, height * .33, height * .28, height * .33, greens[(i + 2) % greens.length]);
      });
      trunks.frustumCulled = crowns.frustumCulled = false;
      crowns.castShadow = true;
      scene.add(trunks, crowns);
    }
    if (bin.shrubs.length) {
      const brush = new T.InstancedMesh(shrubGeo, litter, bin.shrubs.length);
      bin.shrubs.forEach(([x, z, seed], i) => {
        set(brush, i, x, .32 + seed * .29, z, seed * 7, .48 + seed, .42 + seed * .46, .59 + seed, greens[i % greens.length]);
      });
      brush.frustumCulled = false;
      scene.add(brush);
    }
  }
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

export class World {
  constructor(canvas, context, campus, models, binary) {
    this.campus = campus;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0xb9a994, .00155);
    this.camera = new T.PerspectiveCamera(60, 1, .14, 4200);
    this.renderer = new T.WebGLRenderer({ canvas, context, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.45 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputEncoding = T.sRGBEncoding;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.sky = buildSky(this.scene);
    this.sun = new T.DirectionalLight(0xffffff, 1.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const camera = this.sun.shadow.camera;
    Object.assign(camera, { left: -54, right: 54, top: 54, bottom: -54, near: 10, far: 240 });
    camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = .27;
    this.sun.shadow.bias = -.0003;
    this.hemi = new T.HemisphereLight(0xf1f5ff, 0x9d7c56, 1.1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    const texture = groundTexture();
    const batches = new Batches(this.scene);
    this.ground = terrain(this.scene, campus, batches, texture);
    pavement(campus, batches, texture);
    plainBuildings(campus, batches, new Set(models.flatMap(model => model.replaces)), texture);
    batches.flush();
    addModels(this.scene, models, binary);
    vegetation(this.scene, campus);
    this.marker = checkpoint();
    this.scene.add(this.marker.node);
    this.shadowAt = new T.Vector3(Infinity, 0, Infinity);
    this.cameraTarget = new T.Vector3();
    this.look = new T.Vector3();
    this.temp = new T.Vector3();
    this.setLight(0);
    this.resize();
  }

  resize() {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.fov = width / height < 1 ? 67 : 60;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  setLight(index) {
    const light = lighting[index];
    const direction = new T.Vector3(-.66, light.altitude, .88).normalize();
    this.sky.material.uniforms.top.value.set(light.sky);
    this.sky.material.uniforms.horizon.value.set(light.horizon);
    this.sky.material.uniforms.sun.value.set(light.sun);
    this.sky.material.uniforms.direction.value.copy(direction);
    this.sky.material.uniforms.glow.value = index === 2 ? .35 : 1;
    this.sunDirection = direction;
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

  draw(player, view, time, dt, now = false) {
    const { x, z, yaw, speed, mode } = player;
    const cameraYaw = yaw + view.orbit;
    const fx = Math.sin(cameraYaw), fz = -Math.cos(cameraYaw);
    const first = view.type === 'first';
    const scenic = view.type === 'scenic';
    const gap = first ? 0 : scenic ? 31 : (mode === 'car' ? 8.0 : mode === 'cycle' ? 6.3 : 5.9);
    const height = first ? mode === 'car' ? 2.0 : 1.76 : scenic ? 19 : mode === 'car' ? 4.0 : 3.0;
    let cx = x - fx * gap, cz = z - fz * gap;
    const cy = height + view.pitch + (!first && !scenic ? Math.abs(speed) * .047 : 0);
    if (!first && !scenic && this.campus.blocked(cx, cz, .25)) {
      cx = x - fx * gap * .28;
      cz = z - fz * gap * .28;
    }
    const blend = now ? 1 : 1 - Math.exp(-dt * 7.5);
    this.temp.set(cx, cy, cz);
    this.camera.position.lerp(this.temp, blend);
    const ahead = first ? 15 : scenic ? 12 : 17;
    const targetHeight = first ? cy + view.pitch * 2 : scenic ? 2.1 : 1.8;
    this.temp.set(x + fx * ahead, targetHeight, z + fz * ahead);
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
    this.renderer.render(this.scene, this.camera);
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