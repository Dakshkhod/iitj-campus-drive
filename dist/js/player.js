import { clamp, turnTo } from './geo.js';

const T = globalThis.THREE;
export const modes = {
  walk: { speed: 3.4, boost: 6.4, reverse: 2.2, accel: 13, brake: 16, drag: 12, radius: .32, name: 'On foot' },
  cycle: { speed: 11.4, boost: 14.8, reverse: 2.2, accel: 7.6, brake: 11.5, drag: 1.5, radius: .38, base: 1.24, steering: .57, grip: 8, wheel: .347, name: 'Cycle',
    steerIn: 7.5, steerOut: 10, calm: .45, fade: .015, maxYaw: 2.0, yawLag: 16, corner: .10, lean: .26 },
  scooter: { speed: 19.2, boost: 22.5, reverse: 2.5, accel: 9.8, brake: 14.0, drag: 1.7, radius: .42, base: 1.28, steering: .56, grip: 7.5, wheel: .265, name: 'Scooter',
    steerIn: 6.5, steerOut: 9.5, calm: .40, fade: .0145, maxYaw: 1.9, yawLag: 14, corner: .16, lean: .30 },
  car: { speed: 23.6, boost: 27.2, reverse: 5.2, accel: 11.6, brake: 16.0, drag: 1.85, radius: 1.0, base: 2.49, steering: .65, grip: 5.6, wheel: .415, name: 'Car',
    steerIn: 6.2, steerOut: 8.5, calm: .25, fade: .0105, maxYaw: 1.6, yawLag: 13, corner: .20 }
};
// Vehicle handling, per mode:
//   steerIn / steerOut  how fast the wheel turns towards full lock and back to centre (lock per second)
//   calm                how much slower the wheel turns in at top speed than at a standstill
//   fade                how much steering lock is given up as speed rises: lock / (1 + fade * v^2)
//   maxYaw, yawLag      the fastest the vehicle can turn (rad/s) and how quickly it settles into a turn
//   corner              share of top speed shed while steering hard at speed, so it settles into the turn
//   lean                how far a two-wheeler banks into a corner

const material = (color, roughness = .78, metalness = .04) => new T.MeshStandardMaterial({ color, roughness, metalness });
const gold = material(0xf8a71a, .34, .13);
const goldDark = material(0xb95820, .49, .16);
const rubber = material(0x131615, .90, .02);
const black = material(0x111518, .66, .04);
const grey = material(0x6d7572, .42, .34);
const glass = new T.MeshStandardMaterial({ color: 0x18262e, roughness: .16, metalness: .36, transparent: true, opacity: .78, depthWrite: false });
// Procedural seamless normal maps for fabric weave, twill denim, skin relief, and hair strands.
function makeNormalTex(size, heightAt, strength = 1.6, repeat = 1) {
  const data = new Uint8Array(size * size * 4);
  const h = (x, y) => heightAt(((x % size) + size) % size / size, ((y % size) + size) % size / size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
    const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    const o = (y * size + x) * 4;
    data[o] = Math.round(((-dx * inv) * .5 + .5) * 255);
    data[o + 1] = Math.round(((-dy * inv) * .5 + .5) * 255);
    data[o + 2] = Math.round((inv * .5 + .5) * 255);
    data[o + 3] = 255;
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  return tex;
}
const clothNormal = makeNormalTex(64, (u, v) => {
  const a = u * Math.PI * 16, b = v * Math.PI * 16;
  return Math.sin(a) * .35 + Math.sin(b) * .35 + Math.sin(a * 2 + b) * .12;
}, 1.35, 6);
clothNormal.userData = { id: 'cloth-n' };
const denimNormal = makeNormalTex(64, (u, v) => {
  const diag = (u * 14 + v * 14) * Math.PI * 2;
  return Math.sin(diag) * .45 + Math.cos(u * Math.PI * 28) * .16;
}, 1.65, 5);
denimNormal.userData = { id: 'denim-n' };
const skinNormal = makeNormalTex(64, (u, v) => {
  return Math.sin(u * Math.PI * 18) * Math.cos(v * Math.PI * 18) * .18 + Math.sin((u * 7 - v * 11) * Math.PI * 2) * .1;
}, .55, 4);
skinNormal.userData = { id: 'skin-n' };
const hairNormal = makeNormalTex(64, (u, v) => {
  return Math.sin(u * Math.PI * 36) * .45 + Math.sin((u * 12 + v * 3) * Math.PI * 2) * .2;
}, 1.9, 3);
hairNormal.userData = { id: 'hair-n' };

const shadeLens = new T.MeshStandardMaterial({ color: 0x121820, roughness: .12, metalness: .68 });
const eyeWhite = new T.MeshPhysicalMaterial({ color: 0xf4f2ed, roughness: .22, metalness: 0, clearcoat: .65, clearcoatRoughness: .15 });
const irisMat = new T.MeshPhysicalMaterial({ color: 0x2c1b10, roughness: .25, metalness: .04, clearcoat: .75, clearcoatRoughness: .1 });
const soleMat = material(0xedeae0, .72, .02);
const rpKraft = material(0xc48e54, .82);
const rpOrange = material(0xe67b2e, .64);
const rpPaper = material(0xf4efe3, .62);
const rpRedCross = material(0xd83b48, .52);
const rpNavy = material(0x284366, .58);
const rpTeal = material(0x3ec49f, .38, .12);
const chrome = material(0xd5d8c7, .44, .35);
const whiteLight = new T.MeshStandardMaterial({ color: 0xfff7d5, emissive: 0xffe6af, emissiveIntensity: .32 });
const redLight = new T.MeshStandardMaterial({ color: 0x99120e, roughness: .28, metalness: .08, emissive: 0xb8130d, emissiveIntensity: .36 });
const red = material(0xf04e4d, .48, .14);
const shirt = material(0x4ed2b0);
const pants = material(0x2e3b46);
const skin = material(0xb98061);
// Level of detail: a shape used for close-up characters can register a lighter twin (same form, fewer
// segments). Students seen from further away are drawn with the twins; see rig() and setDetail().
const lowRes = new Map();
const twin = (geometry, make) => { lowRes.set(geometry, make); return geometry; };
const lowOf = geometry => {
  const entry = lowRes.get(geometry);
  if (typeof entry !== 'function') return entry || null;
  const made = entry();
  lowRes.set(geometry, made);
  return made;
};
const box = new T.BoxGeometry(1, 1, 1);
const ball = twin(new T.SphereGeometry(1, 24, 18), () => new T.SphereGeometry(1, 9, 7));
const rod = twin(new T.CylinderGeometry(1, 1, 1, 18), () => new T.CylinderGeometry(1, 1, 1, 8));
const taper = twin(new T.CylinderGeometry(1, .80, 1, 20), () => new T.CylinderGeometry(1, .80, 1, 8));
const flare = twin(new T.CylinderGeometry(.82, 1, 1, 20), () => new T.CylinderGeometry(.82, 1, 1, 8));
// A skirt with rings down its length, so its hem can bend with the legs (see skirtWeights).
const skirtShape = twin(new T.CylinderGeometry(.86, .98, 1, 32, 8, true), () => new T.CylinderGeometry(.86, .98, 1, 14, 3, true));
const ring = twin(new T.TorusGeometry(1, .26, 12, 26), () => new T.TorusGeometry(1, .26, 6, 10));
const lathe = (points, depth = 1, segments = 32) => {
  const make = count => {
    const geometry = new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), count);
    geometry.scale(1, 1, depth);
    geometry.computeVertexNormals();
    return geometry;
  };
  return twin(make(segments), () => make(Math.max(8, Math.round(segments / 2.6))));
};
// Continuous multi-ring anatomical tube loft supporting dual-bone skinning and subtle crease shading.
function loftLimb(rings, radialSegs, topBone, botBone, splitY, spanY = .045, makeLow = true) {
  const make = (segCount, step = 1) => {
    const sample = step === 1 ? rings : rings.filter((_, idx) => idx === 0 || idx === rings.length - 1 || idx % step === 0);
    const position = [], uv = [], color = [], index = [];
    for (let i = 0; i < sample.length; i++) {
      const [y, rx, rz, ox = 0, oz = 0, shade = 1, asym = 0] = sample[i];
      const v = i / Math.max(1, sample.length - 1);
      for (let j = 0; j <= segCount; j++) {
        const phi = j / segCount * Math.PI * 2;
        const cs = Math.cos(phi), sn = Math.sin(phi);
        const rxAdj = rx * (1 + asym * (cs < 0 ? .22 : -.12));
        position.push(ox + cs * rxAdj, y, oz + sn * rz);
        uv.push(j / segCount, v * 2);
        const ao = shade * (1 - .07 * Math.max(0, sn) * .4);
        color.push(ao, ao, ao);
      }
    }
    const stride = segCount + 1;
    for (let i = 0; i < sample.length - 1; i++) for (let j = 0; j < segCount; j++) {
      const a = i * stride + j, b = a + stride;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // Average seam normals along j = 0 and j = segCount so limbs have zero lighting seams.
    const norm = geometry.attributes.normal;
    for (let i = 0; i < sample.length; i++) {
      const a = i * stride, b = a + segCount;
      const nx = norm.getX(a) + norm.getX(b), ny = norm.getY(a) + norm.getY(b), nz = norm.getZ(a) + norm.getZ(b);
      const len = Math.hypot(nx, ny, nz) || 1;
      norm.setXYZ(a, nx / len, ny / len, nz / len);
      norm.setXYZ(b, nx / len, ny / len, nz / len);
    }
    return geometry;
  };
  const hi = make(radialSegs, 1);
  return makeLow ? twin(hi, () => make(Math.max(8, Math.round(radialSegs / 2.4)), 2)) : hi;
}
function limbWeights(topBone, botBone, splitY, spanY = .045) {
  return (_, y) => {
    const t = Math.min(1, Math.max(0, (splitY + spanY - y) / (spanY * 2)));
    const w = t * t * (3 - 2 * t);
    if (w <= .001) return [[topBone, 1]];
    if (w >= .999) return [[botBone, 1]];
    return [[topBone, 1 - w], [botBone, w]];
  };
}
const muscle = lathe([[.001, -.5], [.74, -.5], [.80, -.38], [.90, -.15], [.99, .12], [1, .3], [.93, .46], [.6, .5], [.001, .5]]);
const trouser = lathe([[.001, -.5], [.95, -.5], [.93, -.42], [.88, -.2], [.9, .1], [.98, .38], [1, .5], [.001, .5]]);
const sleeveShape = lathe([[.001, -.5], [.78, -.5], [.86, -.44], [.9, -.2], [.97, .15], [1, .36], [.94, .48], [.001, .5]]);
// Anatomical torso shells: athletic taper for boys and natural proportions for girls, smoothly flowing to waist.
const TORSO = {
  boy: { depth: .58, points: [[.001, .048], [.126, .056], [.124, .115], [.129, .185], [.146, .265], [.164, .340], [.172, .385],
    [.168, .416], [.142, .440], [.092, .456], [.054, .466], [.001, .469]] },
  girl: { depth: .62, points: [[.001, .048], [.126, .056], [.114, .115], [.108, .178], [.116, .240], [.128, .298], [.128, .335],
    [.134, .378], [.133, .410], [.110, .435], [.074, .452], [.044, .460], [.001, .463]] }
};
const PELVIS = {
  boy: { depth: .59, points: [[.001, -.058], [.112, -.052], [.128, -.020], [.131, .018], [.128, .052], [.124, .068], [.001, .072]] },
  girl: { depth: .63, points: [[.001, -.058], [.116, -.052], [.134, -.018], [.136, .018], [.126, .050], [.116, .068], [.001, .072]] }
};
const torsoBoy = lathe(TORSO.boy.points, TORSO.boy.depth, 34);
const torsoGirl = lathe(TORSO.girl.points, TORSO.girl.depth, 34);
const pelvisBoy = lathe(PELVIS.boy.points, PELVIS.boy.depth, 32);
const pelvisGirl = lathe(PELVIS.girl.points, PELVIS.girl.depth, 32);
// A panel that follows the torso's surface: openings, pockets, ribbing, straps, prints and patches.
// phi = PI is the front of the body (-z), 0 the back.
const patches = new Map();
function torsoFront(girl, y) {
  const { points, depth } = TORSO[girl ? 'girl' : 'boy'];
  for (let i = 1; i < points.length; i++) {
    const [r0, a] = points[i - 1], [r1, b] = points[i];
    if (y <= b) return -(r0 + (r1 - r0) * Math.max(0, (y - a) / (b - a || 1))) * depth;
  }
  return 0;
}
function torsoPatch(girl, y0, y1, phiA, phiB, lift = .002) {
  const key = [girl, y0, y1, phiA, phiB, lift].join(':');
  if (patches.has(key)) return patches.get(key);
  const { points, depth } = TORSO[girl ? 'girl' : 'boy'];
  const shape = y => {
    for (let i = 1; i < points.length; i++) {
      const [r0, a] = points[i - 1], [r1, b] = points[i];
      if (y <= b || i === points.length - 1) {
        const t = Math.min(1, Math.max(0, (y - a) / (b - a || 1)));
        const len = Math.hypot(r1 - r0, b - a) || 1;
        return { r: r0 + (r1 - r0) * t, nr: (b - a) / len, ny: -(r1 - r0) / len };
      }
    }
  };
  const edge = (phi, t) => Array.isArray(phi) ? phi[0] + (phi[1] - phi[0]) * t : phi;
  const rows = Math.max(3, Math.ceil((y1 - y0) / .010));
  const span = Math.max(Math.abs(edge(phiB, 0) - edge(phiA, 0)), Math.abs(edge(phiB, 1) - edge(phiA, 1)));
  const cols = Math.max(4, Math.ceil(span * 14));
  const position = [], uv = [], index = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, y = y0 + (y1 - y0) * t, { r, nr, ny } = shape(y);
    const p0 = edge(phiA, t), p1 = edge(phiB, t);
    for (let j = 0; j <= cols; j++) {
      const u = j / cols, phi = p0 + (p1 - p0) * u, sin = Math.sin(phi), cos = Math.cos(phi);
      let nx = nr * sin, nyy = ny, nz = nr * cos / depth;
      const n = Math.hypot(nx, nyy, nz) || 1;
      position.push(r * sin + nx / n * lift, y + nyy / n * lift, r * cos * depth + nz / n * lift);
      uv.push(u, t);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  sharedGeos.push(geometry);
  patches.set(key, geometry);
  return geometry;
}
const sharedGeos = [box, ball, rod, taper, flare, ring, muscle, trouser, sleeveShape, torsoBoy, torsoGirl, pelvisBoy, pelvisGirl];
const axle = new T.Vector3(0, 1, 0);

export const characterOptions = {
  boyHair: ['fade', 'quiff', 'parted', 'curly'],
  girlHair: ['waves', 'ponytail', 'braids', 'bun'],
  outfits: ['jacket', 'hoodie', 'tee', 'kurti'],
  boyBottoms: ['jeans', 'cargos', 'shorts'],
  girlBottoms: ['skirt', 'jeans', 'palazzo'],
  beards: ['none', 'stubble', 'beard', 'mustache'],
  eyewear: ['none', 'shades', 'glasses'],
  topColors: [0x2f6a96, 0xd44d56, 0x3a8b74, 0xe8a336, 0x6c5ca4, 0x232933, 0xe86b92, 0xf2ece1],
  bottomColors: [0x263547, 0x1b2026, 0x45586d, 0x7c6855, 0x394b40],
  hairColors: [0x1a1514, 0x3b2419, 0x623925, 0x24262d, 0x742a34],
  skinColors: [0xcfa082, 0xbe8566, 0xab7154, 0x935d48, 0x784f40],
  shoeColors: [0xf2efe8, 0x20252c, 0xc84b44, 0x346489]
};

export function defaultProfile(gender = 'boy') {
  const girl = gender === 'girl';
  return {
    gender: girl ? 'girl' : 'boy',
    outfit: girl ? 'jacket' : 'jacket',
    bottomStyle: girl ? 'skirt' : 'jeans',
    hairStyle: girl ? 'waves' : 'quiff',
    hairColor: girl ? 0x3b2419 : 0x1a1514,
    top: girl ? 0xe86b92 : 0x2f6a96,
    bottom: girl ? 0x1b2026 : 0x263547,
    shoes: 0xf2efe8,
    skin: girl ? 0xcfa082 : 0xbe8566,
    eyewear: 'shades',
    beard: 'none',
    backpack: girl ? false : 0x232933,
    height: girl ? .96 : 1.03
  };
}

export function normalizeProfile(raw = {}) {
  const gender = raw.gender === 'girl' || raw.narrow ? 'girl' : 'boy';
  const base = defaultProfile(gender);
  const validHair = gender === 'girl' ? characterOptions.girlHair : characterOptions.boyHair;
  const validBottoms = gender === 'girl' ? characterOptions.girlBottoms : characterOptions.boyBottoms;
  const legacyStyle = raw.style === 'ponytail' || raw.style === 'bun' ? raw.style : null;
  const hairStyle = validHair.includes(raw.hairStyle) ? raw.hairStyle
    : legacyStyle && validHair.includes(legacyStyle) ? legacyStyle : base.hairStyle;
  return {
    gender,
    outfit: characterOptions.outfits.includes(raw.outfit) ? raw.outfit : base.outfit,
    bottomStyle: validBottoms.includes(raw.bottomStyle) ? raw.bottomStyle : base.bottomStyle,
    hairStyle,
    hairColor: Number.isInteger(raw.hairColor) ? raw.hairColor : Number.isInteger(raw.hair) ? raw.hair : base.hairColor,
    top: Number.isInteger(raw.top) ? raw.top : base.top,
    bottom: Number.isInteger(raw.bottom) ? raw.bottom : Number.isInteger(raw.pants) ? raw.pants : base.bottom,
    shoes: Number.isInteger(raw.shoes) ? raw.shoes : base.shoes,
    skin: Number.isInteger(raw.skin) ? raw.skin : base.skin,
    eyewear: characterOptions.eyewear.includes(raw.eyewear) ? raw.eyewear : base.eyewear,
    beard: gender === 'boy' && characterOptions.beards.includes(raw.beard) ? raw.beard : 'none',
    backpack: raw.backpack === false ? false : Number.isInteger(raw.backpack) ? raw.backpack : base.backpack,
    height: Number.isFinite(raw.height) ? clamp(raw.height, .90, 1.12) : base.height
  };
}

export function randomProfile(gender, rng = Math.random) {
  const pick = list => list[Math.floor(rng() * list.length)];
  const g = gender || (rng() < .5 ? 'girl' : 'boy');
  return normalizeProfile({
    gender: g,
    outfit: pick(characterOptions.outfits),
    bottomStyle: pick(g === 'girl' ? characterOptions.girlBottoms : characterOptions.boyBottoms),
    hairStyle: pick(g === 'girl' ? characterOptions.girlHair : characterOptions.boyHair),
    hairColor: pick(characterOptions.hairColors),
    top: pick(characterOptions.topColors),
    bottom: pick(characterOptions.bottomColors),
    shoes: pick(characterOptions.shoeColors),
    skin: pick(characterOptions.skinColors),
    eyewear: rng() < .26 ? 'shades' : rng() < .42 ? 'glasses' : 'none',
    beard: g === 'boy' ? (rng() < .42 ? pick(['stubble', 'beard', 'mustache']) : 'none') : 'none',
    backpack: rng() < (g === 'girl' ? .45 : .70) ? pick([0x232933, 0x3b4d4a, 0x6f4a3c, 0x3d4356]) : false,
    height: g === 'girl' ? .93 + rng() * .07 : .99 + rng() * .08
  });
}

function block(group, mat, x, y, z, w, h, d, geometry = box) {
  const mesh = new T.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function bar(group, mat, a, b, radius) {
  const sub = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const mesh = block(group, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
    radius, sub.length(), radius, rod);
  mesh.quaternion.setFromUnitVectors(axle, sub.normalize());
  return mesh;
}

function bodyProfile(group, mat, points, width) {
  const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)));
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: width - .06, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, steps: 1
  });
  geometry.translate(0, 0, -(width - .06) / 2);
  geometry.rotateY(-Math.PI / 2);
  const mesh = new T.Mesh(geometry, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function makeCar(driverProfile = null) {
  const model = new T.Group();
  const paint = gold.clone();
  const trim = goldDark.clone();
  const tail = redLight.clone();
  bodyProfile(model, paint, [[-2.03, .53], [-2.09, .86], [-1.85, 1.13], [-.87, 1.24], [1.70, 1.21], [1.98, 1.13], [2.04, .55], [1.77, .41], [-1.78, .41]], 1.99);
  // Contoured outer cabin surround, A/B/C pillars outside the recessed tinted glass, and slimmed interior seats.
  bodyProfile(model, trim, [[-.52, 1.72], [-.27, 1.81], [1.22, 1.80], [1.67, 1.66], [1.56, 1.59], [1.18, 1.71], [-.44, 1.71]], 1.78);
  for (const sign of [-1, 1]) {
    bar(model, trim, [sign * .835, 1.19, -.88], [sign * .815, 1.74, -.46], .062);
    bar(model, trim, [sign * .845, 1.19, .35], [sign * .825, 1.75, .35], .055);
    bar(model, trim, [sign * .835, 1.19, 1.62], [sign * .815, 1.71, 1.37], .074);
    bar(model, trim, [sign * .815, 1.74, -.46], [sign * .815, 1.72, 1.37], .054);
    block(model, black, sign * .43, 1.03, .22, .40, .40, .14);
    block(model, black, sign * .43, .84, .03, .42, .12, .40);
  }
  block(model, black, 0, .99, 1.10, 1.36, .34, .18);
  block(model, black, 0, 1.13, -.48, 1.44, .24, .30);
  bodyProfile(model, glass, [[-.85, 1.23], [-.48, 1.72], [1.23, 1.73], [1.59, 1.59], [1.68, 1.23]], 1.66);
  block(model, black, 0, 1.835, .48, 1.62, .085, 1.75);
  block(model, black, 0, .55, -2.025, 1.9, .25, .23);
  block(model, black, 0, .52, 2.00, 1.97, .24, .19);
  block(model, black, 0, .86, -2.045, 1.14, .27, .065);
  block(model, grey, 0, .82, -2.085, 1.11, .03, .055);
  block(model, chrome, 0, .77, 2.025, .48, .18, .025);
  block(model, black, 0, .77, 2.041, .28, .016, .008);
  block(model, rubber, 0, 1.08, 2.025, .35, .35, .125, ball);
  let driver = null;
  if (driverProfile) {
    // Steering wheel inside the front cabin.
    bar(model, black, [-.42, 1.17, -.33], [-.42, 1.28, -.19], .024);
    const wheelRing = new T.Mesh(ring, black);
    wheelRing.scale.set(.15, .15, .06);
    wheelRing.position.set(-.42, 1.28, -.18);
    wheelRing.rotation.x = .38;
    model.add(wheelRing);

    driver = person('car', driverProfile);
    driver.node.position.set(-.42, .41, .02);
    driver.legs.forEach(({ leg, knee }) => { leg.rotation.x = 1.22; knee.rotation.x = -1.24; });
    driver.arms.forEach(arm => { arm.rotation.x = .92; arm.userData.forearm.rotation.x = .34; });
    model.add(driver.node);
  }
  const wheels = [];
  for (const sign of [-1, 1]) {
    block(model, black, sign * .86, 1.48, .35, .035, .54, .095);
    block(model, black, sign * .838, 1.47, 1.06, .035, .52, .085);
    block(model, black, sign * 1.014, 1.28, -.78, .24, .14, .18);
    block(model, grey, sign * 1.142, 1.275, -.77, .025, .09, .13);
    block(model, whiteLight, sign * .72, .93, -2.035, .35, .16, .076);
    block(model, tail, sign * .833, .94, 2.009, .19, .19, .054);
    block(model, black, sign * .65, 1.907, .52, .075, .08, 1.60);
    block(model, black, sign * .993, .58, .0, .11, .13, 2.65);
    for (const z of [-1.25, 1.24]) {
      const holder = new T.Group();
      holder.position.set(sign * .965, .414, z);
      model.add(holder);
      const wheel = new T.Group();
      const tire = block(wheel, rubber, 0, 0, 0, .415, .32, .415, rod);
      tire.rotation.z = Math.PI / 2;
      const rim = block(wheel, grey, sign * .166, 0, 0, .25, .035, .25, rod);
      rim.rotation.z = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        block(wheel, chrome, sign * .189, Math.cos(angle) * .135, Math.sin(angle) * .135, .032, .040, .04, ball);
      }
      holder.add(wheel);
      wheels.push({ holder, wheel, front: z < 0 });
    }
  }
  return { node: model, wheels, driver, body: model, paint, trim, tail, owned: [paint, trim, tail] };
}

const studentMaterials = new Map();

function clothing(color, fallback, roughness = .78, metalness = .04) {
  if (color === undefined) return fallback;
  const key = color + ':' + roughness + ':' + metalness;
  if (!studentMaterials.has(key)) studentMaterials.set(key, material(color, roughness, metalness));
  return studentMaterials.get(key);
}

function cachedMaterial(key, make) {
  if (!studentMaterials.has(key)) studentMaterials.set(key, make());
  return studentMaterials.get(key);
}

// Skin: warm subsurface tint plus delicate micro-relief normal map.
const skinMaterial = color => cachedMaterial('skin:' + color, () => {
  const tone = new T.Color(color);
  return new T.MeshStandardMaterial({
    color: tone, roughness: .48, metalness: 0, normalMap: skinNormal, normalScale: new T.Vector2(.14, .14),
    emissive: tone.clone().lerp(new T.Color(0xff5e3e), .34), emissiveIntensity: .06
  });
});
// Fabric: cotton fleece weave for tops; twill grain normal map for trousers/denim.
const fabric = (color, roughness = .86, normal = clothNormal, scale = .28) => cachedMaterial('cloth:' + color + ':' + roughness + ':' + (normal?.userData?.id || ''), () => new T.MeshPhysicalMaterial({
  color, roughness, metalness: 0, normalMap: normal, normalScale: new T.Vector2(scale, scale),
  sheen: .55, sheenRoughness: .72, sheenColor: new T.Color(color).lerp(new T.Color(0xffffff), .42)
}));
// Hair: soft strand normal grooves + natural highlight sheen.
const hairMaterial = color => cachedMaterial('hair:' + color, () => {
  const tone = new T.Color(color);
  if (tone.getHSL({}).l < .05) tone.lerp(new T.Color(0x3a2c24), .35);
  return new T.MeshPhysicalMaterial({
    color: tone, roughness: .40, metalness: .02, normalMap: hairNormal, normalScale: new T.Vector2(.32, .32),
    sheen: .78, sheenRoughness: .35, sheenColor: tone.clone().lerp(new T.Color(0xd8c4b0), .45)
  });
});

// Anatomical skull mapping: carved orbital eye sockets, brow ridge, cheekbones, integrated nose bridge/tip/nostrils,
// sculpted upper/lower lips, mentolabial crease, chin and sharp jawline directly inside the head mesh.
function skullPoint(girl, x, y, z) {
  const rx = girl ? .085 : .091, ry = girl ? .111 : .117, rz = girl ? .100 : .106;
  const down = Math.max(0, -y), ax = Math.abs(x);
  let sx = 1 - (girl ? .33 : .25) * down * down;
  // Subtle gonial jaw corner and zygomatic cheek contour.
  sx *= 1 + .052 * Math.exp(-(((y + .12) / .24) ** 2)) * Math.max(0, -z);
  sx *= 1 + .040 * Math.exp(-(((y + .52) / .18) ** 2)) * Math.max(0, .2 - z);
  const sz = z > 0 ? 1 + .06 * Math.max(0, y) - .22 * down : .935;
  let dz = 0;
  if (z < -.15) {
    const f = Math.min(1, Math.max(0, (-z - .15) / .6));
    const sf = f * f * (3 - 2 * f);
    // Deep recessed orbital eye sockets so eyeballs nestle anatomically under the brow arch.
    const orbD = Math.hypot((ax - .345) / .19, (y - .085) / .135);
    dz += .078 * Math.exp(-orbD * orbD * 1.8) * sf;
    // Supraorbital brow ridge arch.
    const browM = Math.exp(-(((y - .225) / .08) ** 2)) * Math.max(0, 1 - ax * 1.45);
    dz -= .034 * browM * sf;
    // Cheekbone lift under outer eye.
    const cheekM = Math.exp(-(((y + .10) / .16) ** 2) - (((ax - .44) / .22) ** 2));
    sx += .024 * cheekM * sf;
    dz -= .026 * cheekM * sf;
    // Integrated sculpted 3D nose: continuous nasal bridge down to defined tip & subtle alar wings.
    const bridgeT = Math.min(1, Math.max(0, (.14 - y) / .38)) * Math.min(1, Math.max(0, (y + .29) / .11));
    const bridgeW = .068 + .022 * Math.max(0, -.05 - y);
    const bridge = Math.exp(-((ax / bridgeW) ** 2)) * bridgeT;
    dz -= (.062 + .095 * Math.exp(-(((y + .19) / .11) ** 2))) * bridge * sf;
    const ala = Math.exp(-(((ax - .092) / .052) ** 2) - (((y + .215) / .055) ** 2));
    dz -= .056 * ala * sf;
    // Integrated sculpted mouth lips + lip seam + defined chin.
    const lipSpan = Math.max(0, 1 - ((ax / .18) ** 2));
    dz -= .044 * Math.exp(-(((y + .408) / .034) ** 2)) * lipSpan * sf;
    dz += .024 * Math.exp(-(((y + .444) / .018) ** 2)) * lipSpan * sf;
    dz -= .042 * Math.exp(-(((y + .478) / .036) ** 2)) * lipSpan * sf;
    const chin = Math.exp(-(((ax / .23) ** 2)) - (((y + .76) / .17) ** 2));
    dz -= (girl ? .068 : .090) * chin * sf;
  }
  return [x * sx * rx, y * ry, (z * sz + dz) * rz];
}

// High-resolution anatomical skull with vertex-baked ambient occlusion, subtle cheek warmth & sculpted lip tint.
const headShapes = new Map();
function headShape(girl, inflate = 0, line = null, detail = true) {
  const key = girl + ':' + inflate + ':' + (line ? line.join('|') : '') + ':' + detail;
  if (headShapes.has(key)) return headShapes.get(key);
  const geometry = detail ? new T.SphereGeometry(1, 64, 48) : new T.SphereGeometry(1, 22, 16);
  if (detail) twin(geometry, () => headShape(girl, inflate, line, false));
  const p = geometry.attributes.position;
  const colors = !line ? new Float32Array(p.count * 3) : null;
  const unit = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    unit.push([x, y, z]);
    let grow = 1 + inflate;
    if (line) {
      const t = Math.min(1, Math.max(0, (hairline(line)([x, y, z]) + .03) / .09));
      grow = 1 - .035 + (inflate + .035) * t * t * (3 - 2 * t);
    }
    const [sx, sy, sz] = skullPoint(girl, x, y, z);
    p.setXYZ(i, sx * grow, sy * grow, sz * grow);
    if (colors) {
      const ax = Math.abs(x), f = z < -.2 ? Math.min(1, (-z - .2) / .5) : 0;
      const orb = Math.exp(-(Math.hypot((ax - .345) / .18, (y - .085) / .12) ** 2) * 1.9) * f;
      const noseUnder = Math.exp(-((ax / .12) ** 2) - (((y + .275) / .045) ** 2)) * f;
      const subChin = y < -.76 ? Math.min(1, (-y - .76) / .20) * (1 - Math.max(0, -z) * .5) : 0;
      const lipMask = (Math.exp(-(((y + .412) / .034) ** 2)) + Math.exp(-(((y + .476) / .036) ** 2))) *
        Math.max(0, 1 - ((ax / .165) ** 2)) * f;
      const lipCrease = Math.exp(-(((y + .444) / .016) ** 2)) * Math.max(0, 1 - ((ax / .155) ** 2)) * f;
      const cheekWarm = Math.exp(-(((y + .14) / .16) ** 2) - (((ax - .44) / .20) ** 2)) * f;
      const baseAo = 1 - .13 * orb - .16 * noseUnder - .11 * subChin - .22 * lipCrease;
      let r = baseAo + (girl ? .035 : .018) * cheekWarm;
      let g = baseAo - (girl ? .025 : .015) * cheekWarm;
      let b = baseAo - (girl ? .025 : .015) * cheekWarm;
      if (lipMask > .01) {
        const lm = Math.min(1, lipMask);
        r += lm * (girl ? .04 : .01);
        g -= lm * (girl ? .31 : .18);
        b -= lm * (girl ? .28 : .18);
      }
      colors[i * 3] = Math.max(.45, Math.min(1.06, r));
      colors[i * 3 + 1] = Math.max(.40, Math.min(1.02, g));
      colors[i * 3 + 2] = Math.max(.38, Math.min(1.02, b));
    }
  }
  if (colors) geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  if (line) {
    const index = geometry.index.array, kept = [], under = unit.map(v => hairline(line)(v) < -.06);
    for (let i = 0; i < index.length; i += 3) {
      if (!(under[index[i]] && under[index[i + 1]] && under[index[i + 2]])) kept.push(index[i], index[i + 1], index[i + 2]);
    }
    geometry.setIndex(kept);
  }
  geometry.computeVertexNormals();
  const n = geometry.attributes.normal, shared = new Map();
  for (let i = 0; i < p.count; i++) {
    const id = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e5)).join(',');
    if (!shared.has(id)) shared.set(id, []);
    shared.get(id).push(i);
  }
  const sum = new T.Vector3();
  for (const list of shared.values()) {
    if (list.length < 2) continue;
    sum.set(0, 0, 0);
    for (const i of list) sum.x += n.getX(i), sum.y += n.getY(i), sum.z += n.getZ(i);
    sum.normalize();
    for (const i of list) n.setXYZ(i, sum.x, sum.y, sum.z);
  }
  sharedGeos.push(geometry);
  headShapes.set(key, geometry);
  return geometry;
}

const depthCache = new Map();
function faceDepth(girl, x, y) {
  const key = girl + ':' + x.toFixed(4) + ':' + y.toFixed(4);
  if (depthCache.has(key)) return depthCache.get(key);
  const mesh = new T.Mesh(headShape(girl));
  const hit = new T.Raycaster(new T.Vector3(x, y, -1), new T.Vector3(0, 0, 1)).intersectObject(mesh)[0];
  const z = hit ? hit.point.z : -.09;
  depthCache.set(key, z);
  return z;
}

// Sculpted contoured 3D eyebrows hugging exact skull depth along the brow arch.
const browGeos = new Map();
function makeBrowGeo(girl) {
  const key = String(girl);
  if (browGeos.has(key)) return browGeos.get(key);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    const x = .012 + u * .028;
    const y = (girl ? .028 : .026) + Math.sin(u * Math.PI * .88) * (girl ? .0048 : .0028) - u * .0025;
    pts.push(new T.Vector3(x, y, faceDepth(girl, x, y) - .0018));
  }
  const curve = new T.CatmullRomCurve3(pts);
  const geo = new T.TubeGeometry(curve, 14, girl ? .0016 : .0023, 6, false);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const t = uv.getX(i);
    const taperR = 1 - .48 * Math.pow(t, 1.5);
    const c = curve.getPointAt(t);
    pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * taperR, c.y + (pos.getY(i) - c.y) * (.72 * taperR), c.z + (pos.getZ(i) - c.z) * .65);
  }
  geo.computeVertexNormals();
  sharedGeos.push(geo);
  browGeos.set(key, geo);
  return geo;
}

// Curved almond upper & lower eyelid shells tightly wrapping the spherical eyeball inside the socket.
const lidGeos = new Map();
function makeEyelidGeo(upper, girl) {
  const key = upper + ':' + girl;
  if (lidGeos.has(key)) return lidGeos.get(key);
  const r = .0118, cols = 14, rows = 4;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    for (let j = 0; j <= cols; j++) {
      const u = j / cols;
      const phi = (u - .5) * 1.18;
      const arch = Math.pow(Math.max(0, Math.sin(u * Math.PI)), .72);
      const tilt = (u - .5) * (girl ? .06 : .03);
      const margin = upper ? (.34 - .28 * arch + tilt) : (-.28 + .20 * arch + tilt);
      const outer = upper ? 1.05 : -.88;
      const theta = margin + (outer - margin) * v;
      const cy = Math.cos(theta), sy = Math.sin(theta);
      const x = r * Math.sin(phi) * cy;
      const y = r * sy;
      const z = -r * Math.cos(phi) * cy;
      pos.push(x, y, z);
      uv.push(u, v);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    if (upper) idx.push(a, a + 1, b, a + 1, b + 1, b);
    else idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  sharedGeos.push(geo);
  lidGeos.set(key, geo);
  return geo;
}

// Slim contoured upper lash line strictly following the curved upper almond margin.
const lashGeos = new Map();
function makeLashGeo(girl) {
  const key = String(girl);
  if (lashGeos.has(key)) return lashGeos.get(key);
  const pts = [], r = .0121;
  for (let j = 0; j <= 10; j++) {
    const u = j / 10, phi = (u - .5) * 1.08;
    const arch = Math.pow(Math.max(0, Math.sin(u * Math.PI)), .72);
    const tilt = (u - .5) * (girl ? .06 : .03);
    const theta = .34 - .28 * arch + tilt;
    const cy = Math.cos(theta);
    pts.push(new T.Vector3(r * Math.sin(phi) * cy, r * Math.sin(theta), -r * Math.cos(phi) * cy));
  }
  const geo = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 12, girl ? .00085 : .00065, 5, false);
  sharedGeos.push(geo);
  lashGeos.set(key, geo);
  return geo;
}

// Sculpted outer auricle ear shell (helix rim + curved lobe) instead of round cheek balls.
const earGeos = new Map();
function makeEarGeo(girl) {
  const key = String(girl);
  if (earGeos.has(key)) return earGeos.get(key);
  const s = new T.Shape();
  const k = girl ? .88 : 1.0;
  s.moveTo(-.004 * k, .014 * k);
  s.bezierCurveTo(.008 * k, .018 * k, .013 * k, .008 * k, .010 * k, -.004 * k);
  s.bezierCurveTo(.009 * k, -.014 * k, .003 * k, -.019 * k, -.004 * k, -.015 * k);
  s.bezierCurveTo(-.008 * k, -.010 * k, -.008 * k, .008 * k, -.004 * k, .014 * k);
  const geo = new T.ExtrudeGeometry(s, { depth: .0045 * k, bevelEnabled: true, bevelThickness: .0025 * k, bevelSize: .002 * k, bevelSegments: 2 });
  geo.center();
  geo.rotateY(Math.PI / 2);
  sharedGeos.push(geo);
  earGeos.set(key, geo);
  return geo;
}

// Hairline masks on the unit sphere: azimuth 0 faces forward, pi is the back of the head.
// Returns how far above the hairline a point is (negative below it).
function hairline(points) {
  return ([x, y, z]) => {
    const a = Math.abs(Math.atan2(x, -z));
    for (let i = 1; i < points.length; i++) {
      const [a0, y0] = points[i - 1], [a1, y1] = points[i];
      if (a <= a1) return y - (y0 + (y1 - y0) * (a - a0) / (a1 - a0));
    }
    return y - points.at(-1)[1];
  };
}
const SHORT_LINE = [[0, .50], [.45, .44], [.85, .36], [1.25, .30], [1.6, .10], [2.2, -.40], [Math.PI, -.58]];
const CROWN_LINE = [[0, .66], [.6, .62], [1.2, .52], [2.0, .30], [Math.PI, .16]];
// Girls' styles: soft volume swept back from the face over the temples, down to the tops of the ears.
const SWEEP_LINE = [[0, .48], [.5, .40], [1.0, .26], [1.4, .16], [2.0, .24], [Math.PI, .34]];
const LONG_LINE = [[0, .50], [.45, .42], [.9, .24], [1.3, -.25], [2.0, -.62], [Math.PI, -.70]];

const hairShell = (girl, inflate, points) => headShape(girl, inflate, points);

// Boys' hair: one sculpted cap per style, built on a grid that starts exactly at the hairline, so the edge
// is a clean curve that feathers into the skin. Its thickness varies smoothly over the head, and fine
// grooves follow the direction the hair is combed. Lengths are fractions of the skull's radius.
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Catmull-Rom through [azimuth, height] knots, mirrored at the front and the back so the line stays symmetric.
function curveLine(points) {
  const pts = [[-points[1][0], points[1][1]], ...points, [2 * Math.PI - points.at(-2)[0], points.at(-2)[1]]];
  return a => {
    a = Math.abs(a);
    let i = 1;
    while (i < pts.length - 2 && a > pts[i + 1][0]) i++;
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
    const t = (a - p1[0]) / (p2[0] - p1[0] || 1), t2 = t * t, t3 = t2 * t;
    return .5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3);
  };
}
// A natural male hairline: gentle temple corners, short sideburns in front of the ears, a curve over each
// ear and a tapered nape.
const BOY_LINE = [[0, .50], [.32, .51], [.58, .53], [.86, .42], [1.08, .26], [1.2, .02], [1.3, -.16], [1.4, -.14],
  [1.5, .12], [1.66, .2], [1.86, .16], [2.08, -.14], [2.5, -.48], [Math.PI, -.58]];
const BOY_HAIR = {
  // Short, neat crop: the sides fade down towards the skin, a little more length on top.
  fade: {
    line: BOY_LINE, edge: .10,
    thick: ({ y, top, front }) => .012 + .010 * smooth(-.1, .5, y) + top * (.030 + .010 * front),
    groove: ({ x, y, z, top }) => top * Math.sin(x * 34) + (1 - top) * Math.sin((y + .2 * z) * 70) * .5,
    fade: ({ y, top }) => .62 * (1 - smooth(-.25, .42, y)) * (1 - top)
  },
  // Short back and sides, with length on top swept up and back from the forehead.
  quiff: {
    line: BOY_LINE, edge: .16,
    thick: ({ y, top, front, v }) => .020 + .012 * smooth(-.3, .4, y) + top * (.040 + .068 * front)
      + .028 * front * smooth(.3, .7, y) * (1 - smooth(.25, .7, v)),
    lift: ({ top, front }) => [0, .009 * top * front, -.008 * top * front],
    groove: ({ x, y, z, top }) => top * Math.sin(x * 30 + Math.sin(z * 6) * .8) + (1 - top) * Math.sin((y - .35 * z) * 46) * .7
  },
  // Side part on the left, combed across: fuller on the right, with a soft fringe at the temple.
  parted: {
    line: BOY_LINE, edge: .14,
    thick: ({ x, y, top, front, z }) => {
      const part = Math.exp(-(((x + .36) / .045) ** 2)) * smooth(-.1, .35, -z) * top;
      return .020 + .012 * smooth(-.3, .4, y) + top * (.042 + .022 * smooth(-.4, .6, x) + .018 * front) - .028 * part;
    },
    lift: ({ top, front, x }) => [.004 * top * front * smooth(-.4, .6, x), .003 * top, -.004 * top * front],
    groove: ({ x, y, z, top }) => top * Math.sin(z * 32 + x * 6) + (1 - top) * Math.sin((y - .3 * z) * 46) * .7
  },
  // Tight curls: a rounded, springy volume broken into many small clumps.
  curly: {
    line: BOY_LINE, edge: .12,
    thick: ({ x, y, z, top }) => {
      const curl = Math.sin(x * 21 + 1.3) * Math.sin(y * 19 + .4) * Math.sin(z * 20 + 2.1)
        + .6 * Math.sin(x * 33 - y * 9 + 2) * Math.sin(z * 31 + y * 13);
      return .040 + .016 * smooth(-.3, .4, y) + top * .055 + .018 * Math.max(-.4, curl) * smooth(-.4, .1, y);
    },
    groove: () => 0
  }
};
const hairCaps = new Map();
function hairCap(girl, style, hair, skin) {
  const spec = BOY_HAIR[style] || BOY_HAIR.quiff;
  const key = [girl, style, spec.fade ? hair.getHex() + ':' + skin.getHex() : ''].join(':');
  if (hairCaps.has(key)) return hairCaps.get(key);
  const line = curveLine(spec.line);
  const cols = 128, rows = 32, position = [], uv = [], color = [], index = [];
  const sample = (a, v) => {
    // A touch of irregularity keeps the hairline from looking drawn with a ruler.
    const edgeY = Math.min(.97, line(a) + .006 * Math.sin(a * 23 + .7) + .004 * Math.sin(a * 41));
    const theta = Math.acos(edgeY) * (1 - v), sin = Math.sin(theta);
    const x = sin * Math.sin(a), y = Math.cos(theta), z = -sin * Math.cos(a);
    const at = { x, y, z, v, a, top: smooth(.42, .86, y), front: smooth(-.35, .9, -z) };
    const grow = 1 + .004 + smooth(0, spec.edge, v) * (spec.thick(at) + .008 * spec.groove(at));
    const [px, py, pz] = skullPoint(girl, x, y, z);
    const [lx, ly, lz] = spec.lift ? spec.lift(at) : [0, 0, 0];
    const lifted = smooth(.05, .35, v);
    position.push(px * grow + lx * lifted, py * grow + ly * lifted, pz * grow + lz * lifted);
    uv.push((a + Math.PI) / (Math.PI * 2), v);
    if (spec.fade) {
      const f = spec.fade(at);
      for (const c of ['r', 'g', 'b']) color.push((hair[c] + (skin[c] - hair[c]) * f) / Math.max(.002, hair[c]));
    }
  };
  for (let i = 0; i < rows; i++) {
    const v = (i / rows) ** 1.25;
    for (let j = 0; j < cols; j++) sample(-Math.PI + 2 * Math.PI * j / cols, v);
  }
  sample(0, 1);
  const pole = rows * cols;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * cols + j, b = i * cols + (j + 1) % cols;
    if (i === rows - 1) { index.push(a, pole, b); continue; }
    index.push(a, a + cols, b, b, a + cols, b + cols);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (spec.fade) geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  sharedGeos.push(geometry);
  hairCaps.set(key, geometry);
  return geometry;
}

// Continuous contoured 3D parametric beard & mustache wrapping smoothly over the sculpted mandible (zero circles/balls).
const beardGeos = new Map();
function makeBeardGeo(kind, hair, skin) {
  const key = [kind, hair.getHex(), skin.getHex()].join(':');
  if (beardGeos.has(key)) return beardGeos.get(key);
  const cols = 88, rows = 22;
  const isStubble = kind === 'stubble', isStache = kind === 'mustache';
  const position = [], uv = [], color = [], index = [];
  const sampleAz = a => {
    const aa = Math.abs(a);
    if (isStache) {
      const up = -.312 - .038 * ((aa / .44) ** 1.6);
      const lo = -.390 - .022 * ((aa / .44) ** 1.4);
      return [up, lo];
    }
    // Sideburn temple join (1.38) -> cheek curve -> mouth-corner sweep -> chin soul-patch dip -> submental jawline.
    const cheek = aa < .22 ? -.545 + .030 * (1 - aa / .22)
      : -.545 + .58 * Math.pow((aa - .22) / 1.18, 1.45);
    const lowJaw = aa < .48 ? -.935 + .06 * (aa / .48)
      : -.875 + .64 * Math.pow((aa - .48) / .92, 1.55);
    return [cheek, lowJaw];
  };
  const aMax = isStache ? .44 : 1.38;
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    for (let j = 0; j <= cols; j++) {
      const u = j / cols, a = -aMax + 2 * aMax * u;
      const [yTop, yBot] = sampleAz(a);
      const y = yTop + (yBot - yTop) * v;
      const sy = Math.sqrt(Math.max(.02, 1 - y * y));
      const x = sy * Math.sin(a), z = -sy * Math.cos(a);
      const [px, py, pz] = skullPoint(false, x, y, z);
      const edgeTop = smooth(0, .28, v), edgeBot = smooth(1, .80, v), edgeSide = smooth(aMax, aMax * .84, Math.abs(a));
      const mask = edgeTop * edgeBot * edgeSide;
      const chinLift = isStache ? 0 : .018 * Math.exp(-(((a / .42) ** 2))) * smooth(.15, .75, v);
      const strand = isStubble ? 0 : Math.sin(a * 94 + Math.sin(v * 6) * .5) * .0035;
      const thick = isStubble ? .007 : isStache ? .020 : (.028 + chinLift + strand);
      const grow = 1.003 + thick * mask;
      position.push(px * grow, py * grow, pz * grow);
      uv.push(u, v);
      const density = (isStubble ? .44 : .96) * mask;
      for (const c of ['r', 'g', 'b']) {
        const col = skin[c] + (hair[c] - skin[c]) * density;
        color.push(col / Math.max(.002, hair[c]));
      }
    }
  }
  const stride = cols + 1;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * stride + j, b = a + stride;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  sharedGeos.push(geometry);
  beardGeos.set(key, geometry);
  return geometry;
}

function addFaceAndHair(spine, face, hair, profile, cycling, seated) {
  // Anatomical adult head-to-body ratio with recessed orbital eyeballs, contoured eyelids, sculpted ears & parametric hair/beard.
  const headY = .618, headZ = -.012;
  const girl = profile.gender === 'girl';
  const head = new T.Group();
  head.position.set(0, headY, headZ);
  head.scale.setScalar(.96);
  spine.add(head);
  const skull = block(head, face, 0, 0, 0, 1, 1, 1, headShape(girl));
  skull.name = 'head';
  skull.castShadow = true;
  const part = (mat, x, y, z, sx, sy, sz, geo = ball) => block(head, mat, x, y, z, sx, sy, sz, geo);
  const at = (x, y, out = 0) => faceDepth(girl, Math.abs(x), y) - out;

  const tone = new T.Color(face.color.getHex());
  const shade = skinMaterial(tone.clone().multiplyScalar(.86).getHex());
  const iris = cachedMaterial('iris2', () => new T.MeshPhysicalMaterial({ color: 0x3b2416, roughness: .22, metalness: .04, clearcoat: .8, clearcoatRoughness: .1 }));
  const pupil = cachedMaterial('pupil', () => material(0x080707, .12, .12));
  const lash = cachedMaterial('lash', () => material(0x16110f, .55));
  const sparkle = cachedMaterial('sparkle', () => new T.MeshBasicMaterial({ color: 0xffffff }));
  const lids = [];

  const eyeX = girl ? .0305 : .0325, eyeY = .010;
  for (const sign of [-1, 1]) {
    const x = sign * eyeX, z = at(x, eyeY) + .0060;
    // Recessed spherical eyeball resting inside the carved orbital socket.
    part(eyeWhite, x, eyeY, z, .0110, .0110, .0110);
    // Anterior cornea iris & pupil flush against the front sclera curve.
    part(iris, x, eyeY - .0002, z - .0084, .0052, .0052, .0034);
    part(pupil, x, eyeY - .0002, z - .0106, .0024, .0024, .0016);
    part(sparkle, x + sign * -.0018, eyeY + .0016, z - .0116, .0009, .0009, .0008);
    // Curved almond upper & lower eyelids tightly hugging the eyeball curvature (zero horizontal bars).
    const lidMat = girl ? shade : face;
    const upperLid = part(lidMat, x, eyeY, z, 1, 1, 1, makeEyelidGeo(true, girl));
    const lowerLid = part(face, x, eyeY, z, 1, 1, 1, makeEyelidGeo(false, girl));
    upperLid.rotation.y = lowerLid.rotation.y = -sign * .16;
    const lashLine = part(lash, x, eyeY, z, 1, 1, 1, makeLashGeo(girl));
    lashLine.rotation.y = -sign * .16;
    const closed = part(face, x, eyeY, z, .0124, .0122, .0128);
    closed.visible = false;
    closed.userData.keep = true;
    lids.push(closed);
    // Sculpted 3D eyebrow contoured along actual brow-ridge coordinates.
    const brow = part(hair, 0, 0, 0, 1, 1, 1, makeBrowGeo(girl));
    if (sign < 0) brow.scale.x = -1;
    // Sculpted outer auricle ear shell.
    const ear = part(face, sign * (girl ? .083 : .089), -.006, .007, 1, 1, 1, makeEarGeo(girl));
    ear.rotation.set(-.08, sign * .32, sign * -.10);
    if (sign < 0) ear.scale.x = -1;
  }

  // Continuous sculpted parametric jawline beard & mustache (zero circular/ball patches).
  if (!girl && profile.beard && profile.beard !== 'none') {
    if (profile.beard === 'mustache' || profile.beard === 'beard' || profile.beard === 'stubble') {
      part(hair, 0, 0, 0, 1, 1, 1, makeBeardGeo('mustache', hair.color, face.color));
    }
    if (profile.beard === 'beard' || profile.beard === 'stubble') {
      part(hair, 0, 0, 0, 1, 1, 1, makeBeardGeo(profile.beard, hair.color, face.color));
    }
  }

  if (profile.eyewear === 'shades' || profile.eyewear === 'glasses') {
    const shadesOn = profile.eyewear === 'shades';
    const lensMat = shadesOn ? shadeLens : glass;
    const eyeSpec = cachedMaterial('eyegeo:' + girl, () => {
      const rim = new T.TorusGeometry(.0165, .0016, 8, 24);
      rim.scale(1.18, .92, .75);
      const makeArm = sign => {
        const z = at(sign * eyeX, eyeY) - .0135;
        const pts = [
          new T.Vector3(sign * (eyeX + .0185), eyeY + .0035, z + .001),
          new T.Vector3(sign * (girl ? .081 : .087), eyeY + .0045, -.025),
          new T.Vector3(sign * (girl ? .084 : .090), -.002, .016)
        ];
        return new T.TubeGeometry(new T.CatmullRomCurve3(pts), 10, .0017, 6, false);
      };
      const leftArm = makeArm(-1), rightArm = makeArm(1);
      sharedGeos.push(rim, leftArm, rightArm);
      return { rim, leftArm, rightArm };
    });
    for (const sign of [-1, 1]) {
      const x = sign * eyeX, z = at(x, eyeY) - .0135;
      const rim = part(black, x, eyeY + .0005, z, 1, 1, 1, eyeSpec.rim);
      rim.rotation.y = -sign * .14;
      part(lensMat, x, eyeY + .0005, z + .0004, .0190, .0148, .0024, rod).rotation.set(Math.PI / 2, 0, sign * .14);
      part(black, 0, 0, 0, 1, 1, 1, sign < 0 ? eyeSpec.leftArm : eyeSpec.rightArm);
    }
    part(black, 0, eyeY + .004, at(0, eyeY + .004) - .0135, .016, .0024, .0026, box);
  }

  // Hair: smooth anatomical hair caps & cached sculpted 3D locks/ribbons/plaits (no bumpy spheres).
  const style = profile.hairStyle;
  const long = girl && (style === 'waves' || style === 'braids');
  if (!girl) {
    const cap = part(hair, 0, 0, 0, 1, 1, 1, hairCap(girl, style, hair.color, face.color));
    cap.castShadow = true;
  } else {
    const shell = part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .046, long ? LONG_LINE : SHORT_LINE));
    shell.castShadow = true;
  }
  if (girl) part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .086, CROWN_LINE));
  if (girl) part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .072, SWEEP_LINE));
  const strandRibbon = (key, pts, rTop, rBot = rTop * .45) => {
    const geo = cachedMaterial('hrib:' + key, () => {
      const curve = new T.CatmullRomCurve3(pts.map(([px, py, pz]) => new T.Vector3(px, py, pz)));
      const g = new T.TubeGeometry(curve, 18, rTop, 8, false);
      const pos = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const t = uv.getX(i), k = (rTop + (rBot - rTop) * t) / rTop;
        const c = curve.getPointAt(t);
        pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * k, c.y + (pos.getY(i) - c.y) * k, c.z + (pos.getZ(i) - c.z) * (.7 * k));
      }
      g.computeVertexNormals();
      sharedGeos.push(g);
      return g;
    });
    part(hair, 0, 0, 0, 1, 1, 1, geo);
    return geo;
  };
  if (style === 'waves') {
    for (const sign of [-1, 1]) {
      strandRibbon('w1:' + sign, [[sign * .068, .055, -.035], [sign * .092, -.025, -.022], [sign * .090, -.120, -.016], [sign * .078, -.215, -.026]], .024, .012);
      strandRibbon('w2:' + sign, [[sign * .054, .042, .056], [sign * .068, -.060, .076], [sign * .062, -.175, .084], [sign * .048, -.255, .076]], .032, .016);
    }
    strandRibbon('w0', [[0, .052, .082], [0, -.055, .106], [0, -.165, .104], [0, -.258, .092]], .048, .026);
  } else if (style === 'ponytail') {
    const tie = part(fabric(profile.top), 0, .036, .102, .022, .022, .014, ring);
    tie.rotation.x = .32;
    const tailGeo = cachedMaterial('hpone', () => {
      const g = lathe([[.001, 0], [.018, .01], [.038, -.035], [.046, -.10], [.038, -.18], [.018, -.23], [.001, -.245]], .82, 22);
      sharedGeos.push(g);
      return g;
    });
    const tail = part(hair, 0, .032, .108, 1, 1, 1, tailGeo);
    tail.rotation.x = .26;
    tail.userData.tail = true;
  } else if (style === 'bun') {
    const bunGeo = cachedMaterial('hbun', () => {
      const g = lathe([[.001, -.025], [.036, -.02], [.048, .005], [.042, .032], [.018, .044], [.001, .046]], .95, 24);
      sharedGeos.push(g);
      return g;
    });
    part(hair, 0, .094, .062, 1, 1, 1, bunGeo).rotation.x = -.32;
    part(fabric(profile.top), 0, .088, .060, .044, .012, .044, ring).rotation.x = Math.PI / 2 - .32;
  } else if (style === 'braids') {
    for (const sign of [-1, 1]) {
      for (const offset of [-1, 1]) {
        const pts = [];
        for (let b = 0; b <= 10; b++) {
          const u = b / 10;
          pts.push([sign * (.080 + u * .020) + Math.sin(u * Math.PI * 5) * .006 * offset, .005 - u * .275, .008 - u * .072 + Math.cos(u * Math.PI * 5) * .005 * offset]);
        }
        strandRibbon('br:' + sign + ':' + offset, pts, .011, .0065);
      }
      part(fabric(profile.top), sign * .099, -.255, -.060, .011, .007, .011, ring).rotation.x = Math.PI / 2;
    }
  }

  if (cycling || seated) {
    const shellMat = clothing(seated ? 0x263039 : 0xe9eef2, black, .28, .22);
    const accent = clothing(profile.top, gold, .35, .18);
    part(shellMat, 0, .050, .010, .118, .086, .126);
    part(accent, 0, .086, .008, .036, .056, .124);
    if (seated) {
      const visor = part(shadeLens, 0, .010, -.098, .102, .036, .050, rod);
      visor.rotation.x = Math.PI / 2;
    }
  }
  return lids;
}

// Characters are built from many small parts in many colours. Parts with plain materials share one
// white vertex-coloured material per finish (roughness, metalness, sheen), their colour moving into the
// vertices, so the whole crowd draws with a handful of materials.
const classMaterials = new Map();
function classMaterial(source) {
  if (!source.isMeshStandardMaterial || source.transparent || source.map) return null;
  const physical = !!source.isMeshPhysicalMaterial;
  const rough = Math.round(source.roughness / .15) * .15, metal = Math.round(source.metalness / .2) * .2;
  const glow = source.emissiveIntensity > .03 && source.emissive.getHex() !== 0;
  const nMap = source.normalMap || null;
  const nId = nMap ? (nMap.userData?.id || nMap.uuid) : 'none';
  const key = [physical, rough.toFixed(2), metal.toFixed(1), physical && source.sheen > 0, glow, nId].join(':');
  if (!classMaterials.has(key)) {
    const options = { color: 0xffffff, vertexColors: true, roughness: rough, metalness: metal };
    if (glow) Object.assign(options, { emissive: 0xc8664a, emissiveIntensity: .06 });
    if (nMap) Object.assign(options, { normalMap: nMap, normalScale: source.normalScale || new T.Vector2(1, 1) });
    classMaterials.set(key, physical
      ? new T.MeshPhysicalMaterial({ ...options, sheen: source.sheen, sheenRoughness: .6, sheenColor: new T.Color(0x9a9a9a) })
      : new T.MeshStandardMaterial(options));
  }
  return classMaterials.get(key);
}

// Merge meshes into one geometry in `root` space. Everything is written straight into typed arrays sized
// up front (no per-part clones or growing arrays), which keeps building a character to a few ms.
//   color: 'tint' bakes each part's material colour (times the geometry's own colours, e.g. a hair
//          fade) into vertex colours; 'copy' keeps the geometry's colours; null adds none.
//   boneOf: when given, adds skinning: every vertex follows its part's parent joint, or, for a part with
//           userData.weights (a function of the vertex in the part's own space), a blend of joints.
const partMatrix = new T.Matrix4(), partNormal = new T.Matrix3(), scratch = new T.Vector3();
function mergeParts(parts, toRoot, color, withUv, boneOf, shapeOf = mesh => mesh.geometry) {
  let vertices = 0, indices = 0;
  for (const mesh of parts) {
    const geometry = shapeOf(mesh);
    vertices += geometry.attributes.position.count;
    indices += geometry.index ? geometry.index.count : geometry.attributes.position.count;
  }
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3);
  const colors = color ? new Float32Array(vertices * 3) : null, uvs = withUv ? new Float32Array(vertices * 2) : null;
  const skinIndex = boneOf ? new Uint16Array(vertices * 4) : null, skinWeight = boneOf ? new Float32Array(vertices * 4) : null;
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  let v = 0, i = 0;
  for (const mesh of parts) {
    const geometry = shapeOf(mesh), source = geometry.attributes.position, normals = geometry.attributes.normal;
    const shades = geometry.attributes.color, coords = geometry.attributes.uv, tint = mesh.material.color;
    partMatrix.multiplyMatrices(toRoot, mesh.matrixWorld);
    partNormal.getNormalMatrix(partMatrix);
    const bone = boneOf ? boneOf(mesh.parent) : 0, weights = boneOf && mesh.userData.weights;
    for (let k = 0; k < source.count; k++) {
      const o = (v + k) * 3;
      scratch.fromBufferAttribute(source, k).applyMatrix4(partMatrix);
      position[o] = scratch.x; position[o + 1] = scratch.y; position[o + 2] = scratch.z;
      if (normals) {
        scratch.fromBufferAttribute(normals, k).applyMatrix3(partNormal).normalize();
        normal[o] = scratch.x; normal[o + 1] = scratch.y; normal[o + 2] = scratch.z;
      }
      if (color === 'tint') {
        colors[o] = tint.r * (shades ? shades.getX(k) : 1);
        colors[o + 1] = tint.g * (shades ? shades.getY(k) : 1);
        colors[o + 2] = tint.b * (shades ? shades.getZ(k) : 1);
      } else if (color === 'copy') {
        colors[o] = shades.getX(k); colors[o + 1] = shades.getY(k); colors[o + 2] = shades.getZ(k);
      }
      if (uvs) { uvs[(v + k) * 2] = coords.getX(k); uvs[(v + k) * 2 + 1] = coords.getY(k); }
      if (weights) {
        const blend = weights(source.getX(k), source.getY(k), source.getZ(k));
        for (let j = 0; j < blend.length; j++) {
          skinIndex[(v + k) * 4 + j] = boneOf(blend[j][0]);
          skinWeight[(v + k) * 4 + j] = blend[j][1];
        }
      } else if (skinIndex) { skinIndex[(v + k) * 4] = bone; skinWeight[(v + k) * 4] = 1; }
    }
    if (geometry.index) for (let k = 0; k < geometry.index.count; k++) index[i++] = geometry.index.getX(k) + v;
    else for (let k = 0; k < source.count; k++) index[i++] = k + v;
    v += source.count;
  }
  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.BufferAttribute(position, 3));
  merged.setAttribute('normal', new T.BufferAttribute(normal, 3));
  if (colors) merged.setAttribute('color', new T.BufferAttribute(colors, 3));
  if (uvs) merged.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  if (skinIndex) {
    merged.setAttribute('skinIndex', new T.BufferAttribute(skinIndex, 4));
    merged.setAttribute('skinWeight', new T.BufferAttribute(skinWeight, 4));
  }
  merged.setIndex(new T.BufferAttribute(index, 1));
  merged.computeBoundingSphere();
  return merged;
}

// Group a model's meshes by the material they will be drawn with. With `classes`, plain materials fold
// into shared vertex-coloured ones (see classMaterial), so a whole crowd shares a handful of materials.
// Parts that are shown and hidden on their own (props, closed eyelids) are left out.
function bucketParts(root, classes) {
  const buckets = new Map();
  const walk = node => {
    for (const child of node.children) {
      if (!child.visible || child.userData.keep || child.userData.rigged) continue;
      if (child.isMesh && !child.isSkinnedMesh && !child.isInstancedMesh && !Array.isArray(child.material) && !child.children.length) {
        const target = classes && !(classes === 'static' && child.material.emissive?.getHex())
          ? classMaterial(child.material) || child.material : child.material;
        if (!buckets.has(target)) buckets.set(target, []);
        buckets.get(target).push(child);
      }
      walk(child);
    }
  };
  walk(root);
  return buckets;
}

function colorMode(target, parts) {
  if (target !== parts[0].material || parts.some(part => part.material !== target)) return 'tint';
  return target.vertexColors && parts.every(part => part.geometry.attributes.color) ? 'copy' : null;
}

// Rigid skinning: every moving joint of a character or vehicle becomes a bone, and all parts drawn with
// the same material become ONE skinned mesh whose vertices each follow their own joint on the GPU. Poses
// and animation code are untouched (they still rotate the same joint objects) and the picture is the
// same, but a character drops from 15-30 draw calls to a handful, and a driven car from ~60 to a dozen.
function rig(root, classes = false, lod = false) {
  root.updateMatrixWorld(true);
  const toRoot = new T.Matrix4().copy(root.matrixWorld).invert();
  const bones = [], boneIndex = new Map();
  const boneOf = node => {
    if (!boneIndex.has(node)) { boneIndex.set(node, bones.length); bones.push(node); }
    return boneIndex.get(node);
  };
  const merged = [], near = [], far = [];
  const skinned = (geometry, target, parts) => {
    // Limbs swing beyond the rest pose, so give the culling sphere some slack.
    geometry.boundingSphere.radius += 1.2;
    const mesh = new T.SkinnedMesh(geometry, target);
    mesh.castShadow = parts.some(part => part.castShadow);
    mesh.receiveShadow = true;
    merged.push(mesh);
    return mesh;
  };
  for (const [target, parts] of bucketParts(root, classes)) {
    if (parts.length < 2 && target === parts[0].material) continue;
    const color = colorMode(target, parts);
    if (target.vertexColors && !color) continue;
    const withUv = parts.every(part => part.geometry.attributes.uv);
    if ((target.map || target.normalMap) && !withUv) continue;
    const mesh = skinned(mergeParts(parts, toRoot, color, withUv, boneOf), target, parts);
    if (lod && parts.some(part => lowOf(part.geometry))) {
      // The same parts built from their lighter twins, following the same joints.
      const shapeOf = part => lowOf(part.geometry) || part.geometry;
      const lighter = skinned(mergeParts(parts, toRoot, color, withUv && parts.every(part => shapeOf(part).attributes.uv), boneOf, shapeOf), target, parts);
      lighter.visible = false;
      near.push(mesh);
      far.push(lighter);
    }
    for (const part of parts) part.removeFromParent();
  }
  if (lod) root.userData.detail = { near, far, showingFar: false };
  root.userData.rigged = true;
  if (!merged.length) return root;
  // Bones are the existing joint objects; their current world matrices define the rest pose.
  const skeleton = new T.Skeleton(bones, bones.map(bone => new T.Matrix4().copy(bone.matrixWorld).invert()));
  for (const mesh of merged) {
    root.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton, mesh.matrixWorld);
  }
  return root;
}

// Students switch to their lighter build beyond about 28 m, where the extra segments are smaller than a
// pixel; close up they are exactly as detailed as before.
export function setDetail(actor, distance) {
  const detail = actor.node.userData.detail;
  if (!detail) return;
  const far = detail.showingFar ? distance > 25 : distance > 28;
  if (far === detail.showingFar) return;
  detail.showingFar = far;
  for (const mesh of detail.near) mesh.visible = !far;
  for (const mesh of detail.far) mesh.visible = far;
}

function rigAsset(asset) {
  rig(asset.node);
  return asset;
}

// Sculpted beveled palm + articulated 4-finger curl + contoured opposable thumb (zero spherical blobs).
const palmGeos = new Map();
function makePalmGeo(girl) {
  const key = String(girl);
  if (palmGeos.has(key)) return palmGeos.get(key);
  const s = new T.Shape();
  const k = girl ? .88 : 1.0;
  s.moveTo(-.012 * k, 0);
  s.lineTo(.012 * k, 0);
  s.quadraticCurveTo(.019 * k, -.020 * k, .018 * k, -.044 * k);
  s.lineTo(-.018 * k, -.044 * k);
  s.quadraticCurveTo(-.019 * k, -.020 * k, -.012 * k, 0);
  const geo = new T.ExtrudeGeometry(s, { depth: .009 * k, bevelEnabled: true, bevelThickness: .0045 * k, bevelSize: .0035 * k, bevelSegments: 2 });
  geo.center();
  geo.rotateY(Math.PI / 2);
  sharedGeos.push(geo);
  palmGeos.set(key, geo);
  return geo;
}
const fingerGeo = lathe([[.001, 0], [.92, -.02], [1.0, -.25], [.88, -.65], [.65, -.95], [.001, -1.0]], .9, 12);
sharedGeos.push(fingerGeo);

function addHand(forearm, mat, girl, sign) {
  const k = girl ? .88 : 1.0;
  const hand = new T.Group();
  hand.position.set(0, -.212, 0);
  // Sculpted beveled anatomical palm.
  block(hand, mat, 0, -.024 * k, 0, 1, 1, 1, makePalmGeo(girl));
  // Four individually separated tapered fingers along knuckle line (index -> pinky).
  const fingers = [[-.014, .035, .0037], [-.0045, .039, .0039], [.005, .036, .0037], [.014, .029, .0032]];
  for (const [fz, len, rad] of fingers) {
    const prox = block(hand, mat, sign * -.001, -.043 * k, fz * k, rad * k, len * .58 * k, rad * 1.05 * k, fingerGeo);
    prox.rotation.z = -sign * .16;
    const dist = block(hand, mat, sign * -.0045, -.064 * k, fz * k, rad * .86 * k, len * .48 * k, rad * .92 * k, fingerGeo);
    dist.rotation.z = -sign * .38;
  }
  // Opposable 2-segment thumb angled naturally forward.
  const thumb1 = block(hand, mat, sign * -.003, -.018 * k, -.018 * k, .0052 * k, .025 * k, .0056 * k, fingerGeo);
  thumb1.rotation.set(-.58, 0, -sign * .22);
  const thumb2 = block(hand, mat, sign * -.006, -.036 * k, -.028 * k, .0044 * k, .020 * k, .0048 * k, fingerGeo);
  thumb2.rotation.set(-.34, 0, -sign * .35);
  forearm.add(hand);
  return hand;
}

// Extruded multi-panel modern sneakers: sculpted rocker midsole, waffle outsole, contoured collar & toe cap.
const shoeGeos = new Map();
function getShoeGeos(girl) {
  const key = String(girl);
  if (shoeGeos.has(key)) return shoeGeos.get(key);
  const k = girl ? .94 : 1.06, h = girl ? .98 : 1.06;
  const upperShape = new T.Shape([
    [-.132 * k, -.015 * h], [-.136 * k, .006 * h], [-.090 * k, .024 * h], [-.022 * k, .048 * h],
    [.010 * k, .052 * h], [.026 * k, .036 * h], [.062 * k, .040 * h], [.082 * k, .054 * h],
    [.092 * k, .016 * h], [.086 * k, -.015 * h]
  ].map(([z, y]) => new T.Vector2(z, y)));
  const upper = new T.ExtrudeGeometry(upperShape, {
    depth: .064 * k, bevelEnabled: true, bevelThickness: .012 * k, bevelSize: .008 * k, bevelSegments: 3
  });
  upper.translate(0, 0, -.032 * k);
  upper.rotateY(-Math.PI / 2);

  const midShape = new T.Shape([
    [-.142 * k, -.014 * h], [-.145 * k, .003 * h], [-.095 * k, .002 * h], [.088 * k, .004 * h],
    [.096 * k, -.012 * h], [.082 * k, -.022 * h], [-.118 * k, -.022 * h]
  ].map(([z, y]) => new T.Vector2(z, y)));
  const midsole = new T.ExtrudeGeometry(midShape, {
    depth: .070 * k, bevelEnabled: true, bevelThickness: .011 * k, bevelSize: .006 * k, bevelSegments: 2
  });
  midsole.translate(0, 0, -.035 * k);
  midsole.rotateY(-Math.PI / 2);

  const outShape = new T.Shape([
    [-.136 * k, -.020 * h], [.084 * k, -.020 * h], [.080 * k, -.029 * h], [-.120 * k, -.029 * h]
  ].map(([z, y]) => new T.Vector2(z, y)));
  const outsole = new T.ExtrudeGeometry(outShape, {
    depth: .068 * k, bevelEnabled: true, bevelThickness: .008 * k, bevelSize: .004 * k, bevelSegments: 1
  });
  outsole.translate(0, 0, -.034 * k);
  outsole.rotateY(-Math.PI / 2);

  const built = { upper, midsole, outsole, k, h };
  sharedGeos.push(upper, midsole, outsole);
  shoeGeos.set(key, built);
  return built;
}

function addShoe(knee, mat, girl) {
  const { upper, midsole, outsole, k, h } = getShoeGeos(girl);
  const y = -.446, zOff = -.012;
  block(knee, mat, 0, y + .018 * h, zOff, 1, 1, 1, upper);
  block(knee, soleMat, 0, y + .004 * h, zOff, 1, 1, 1, midsole);
  block(knee, cachedMaterial('outsole', () => material(0x282625, .92)), 0, y + .002 * h, zOff, 1, 1, 1, outsole);
  // Crisp angled lace vamp slats + padded tongue + heel stabilizer tab.
  const laceMat = cachedMaterial('laces', () => material(0xf4f1ea, .72));
  for (let i = 0; i < 3; i++) {
    const lz = zOff - .042 * k - i * .017 * k, ly = y + .041 * h - i * .0065 * h;
    const strap = block(knee, laceMat, 0, ly, lz, .036 * k, .0035, .0065 * k, box);
    strap.rotation.x = .38;
  }
  block(knee, soleMat, 0, y + .046 * h, zOff + .084 * k, .030 * k, .024 * h, .012, box);
}

// Skirt skinning: the waist stays on the hips, and further down the skirt follows the thighs more and
// more, each side its own leg, so a striding thigh carries the hem forward instead of cutting through
// it. Vertices are in the unit skirt shape: y from .5 (waist) to -.5 (hem), x from -1 (left) to 1.
function skirtWeights(spine, left, right) {
  return (x, y) => {
    // The hips pivot a little below the waistband; from there down the skirt soon moves with the thigh,
    // whose top rises as it swings forward.
    const down = Math.min(1, Math.max(0, (.5 - y - .14) / .42));
    const follow = .78 * down * down * (3 - 2 * down);
    const s = Math.min(1, Math.max(0, (x + .32) / .64));
    const toRight = s * s * (3 - 2 * s);
    const blend = [[spine, 1 - follow]];
    if (follow * (1 - toRight) > 0) blend.push([left, follow * (1 - toRight)]);
    if (follow * toRight > 0) blend.push([right, follow * toRight]);
    return blend;
  };
}

function person(pose = 'walk', rawProfile = {}, lod = false) {
  const profile = normalizeProfile(rawProfile);
  const girl = profile.gender === 'girl';
  const model = new T.Group();
  const cycling = pose === 'cycle';
  const seated = pose === 'scooter' || pose === 'car';
  const base = cycling ? 1.10 : pose === 'scooter' ? .91 : pose === 'car' ? .58 : .90;
  const outfit = profile.outfit;
  const bottomStyle = profile.bottomStyle;
  const top = fabric(profile.top, .84, clothNormal, .28);
  const bottom = fabric(profile.bottom, .88, denimNormal, bottomStyle === 'jeans' || bottomStyle === 'cargos' ? .34 : .18);
  const shoeMat = clothing(profile.shoes, soleMat, .55);
  const face = skinMaterial(profile.skin);
  const hair = hairMaterial(profile.hairColor);
  const innerTee = fabric(0xf4f0e8, .88, clothNormal, .24);
  const trim = fabric(new T.Color(profile.top).multiplyScalar(.62).getHex(), .9, clothNormal, .28);
  const spine = new T.Group();
  spine.position.y = base;
  if (cycling) spine.rotation.x = -.31;
  model.add(spine);

  const shoulderW = girl ? .132 : .160;
  const hipW = girl ? .132 : .126;
  const skirt = girl && bottomStyle === 'skirt' && !cycling;
  const shorts = bottomStyle === 'shorts' && !cycling;
  const torso = girl ? torsoGirl : torsoBoy;
  const pelvis = girl ? pelvisGirl : pelvisBoy;

  // Seamless anatomical pelvis matching waist cleanly without hip step/overhang.
  block(spine, skirt || outfit === 'kurti' ? bottom : bottom, 0, 0, .004, 1, 1, 1, pelvis);
  let skirtMesh = null, kurtiMesh = null;
  if (skirt) {
    skirtMesh = block(spine, bottom, 0, -.055, .005, .142, .23, .096, skirtShape);
    block(spine, bottom, 0, .02, .006, .134, .006, .096, rod);
    block(spine, bottom, 0, .068, .006, .124, .024, .090, rod);
  } else if (outfit === 'jacket' || outfit === 'hoodie') {
    block(spine, black, 0, .064, .002, hipW * .98, .024, girl ? .079 : .076, rod);
    block(spine, chrome, 0, .064, torsoFront(girl, .064) - .004, .028, .020, .009, box);
  }

  // Smooth sculpted torso shell + crisp surface garment trims.
  const shell = block(spine, top, 0, 0, 0, 1, 1, 1, torso);
  shell.castShadow = true;
  const F = Math.PI;
  const patch = (mat, y0, y1, phi0, phi1, lift) => block(spine, mat, 0, 0, 0, 1, 1, 1, torsoPatch(girl, y0, y1, phi0, phi1, lift));
  const band = (mat, y0, y1, lift) => patch(mat, y0, y1, 0, Math.PI * 2, lift);
  const shade = fabric(new T.Color(profile.top).multiplyScalar(.84).getHex(), .9, clothNormal, .28);
  const neckY = girl ? .449 : .455;
  const neckband = (mat, r, thick = .028) => {
    const collar = new T.Mesh(ring, mat);
    collar.scale.set(r, r * .86, thick);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, neckY, -.005);
    spine.add(collar);
    return collar;
  };
  if (outfit === 'jacket') {
    const open = [F - .20, F - .50], openR = [F + .20, F + .50];
    patch(innerTee, .075, .47, open, openR, .0025);
    patch(trim, .075, .47, [F - .27, F - .58], open, .0045);
    patch(trim, .075, .47, openR, [F + .27, F + .58], .0045);
    band(trim, .060, .108, .008);
    band(innerTee, .079, .087, .009);
    patch(innerTee, .300, .366, F + .62, F + .90, .005);
    patch(trim, .311, .355, F + .67, F + .85, .006);
    neckband(trim, girl ? .054 : .064, .032);
  } else if (outfit === 'hoodie') {
    // Cached sculpted folded cowl hood draping continuously behind neck & upper shoulders + chest-hugging drawcords.
    const hoodSpec = cachedMaterial('hhood:' + girl, () => {
      const cowlPts = [
        new T.Vector3(-(girl ? .068 : .080), .426, -.005),
        new T.Vector3(-(girl ? .086 : .098), .424, .052),
        new T.Vector3(0, .406, .098),
        new T.Vector3(girl ? .086 : .098, .424, .052),
        new T.Vector3(girl ? .068 : .080, .426, -.005)
      ];
      const cowl = new T.TubeGeometry(new T.CatmullRomCurve3(cowlPts), 20, girl ? .026 : .030, 10, false);
      const cord = sign => {
        const x = sign * .022;
        const pts = [.426, .398, .368, .338, .312].map((y, idx) =>
          new T.Vector3(x + sign * idx * .001, y, torsoFront(girl, y) - .0045));
        return new T.TubeGeometry(new T.CatmullRomCurve3(pts), 8, .0026, 6, false);
      };
      const cL = cord(-1), cR = cord(1);
      sharedGeos.push(cowl, cL, cR);
      return { cowl, cL, cR };
    });
    block(spine, top, 0, 0, 0, 1, 1, 1, hoodSpec.cowl);
    patch(shade, .33, .44, -.65, .65, .016);
    neckband(top, girl ? .058 : .068, .042);
    patch(shade, .105, .212, F - .60, F + .60, .006);
    patch(top, .202, .218, F - .54, F + .54, .007);
    band(shade, .058, .098, .007);
    for (const sign of [-1, 1]) {
      block(spine, innerTee, 0, 0, 0, 1, 1, 1, sign < 0 ? hoodSpec.cL : hoodSpec.cR);
      block(spine, chrome, sign * .026, .309, torsoFront(girl, .312) - .0045, .0045, .010, .0045, rod);
    }
  } else if (outfit === 'kurti') {
    if (!skirt) kurtiMesh = block(spine, top, 0, -.055, .005, girl ? .138 : .134, .23, girl ? .092 : .088, skirtShape);
    patch(trim, .30, .445, F - .07, F + .07, .004);
    for (const y of [.33, .37, .41]) block(spine, chrome, 0, y, torsoFront(girl, y) - .004, .0045, .0045, .003, ball);
    block(spine, trim, 0, neckY + .008, -.005, girl ? .054 : .062, .028, girl ? .052 : .058, rod);
    band(trim, .070, .084, .005);
    if (girl) {
      const scarf = fabric(profile.shoes === 0xf2efe8 ? 0xf3d48c : profile.shoes, .9, clothNormal, .24);
      const T2 = Math.PI * 2;
      patch(scarf, .085, .462, [F + .06, F + .50], [F + .62, F + 1.06], .008);
      patch(scarf, .07, .462, [T2 - .95, T2 - .55], [T2 - 1.10, T2 - .62], .008);
      patch(trim, .085, .095, F + .06, F + .50, .0085);
    }
  } else {
    neckband(trim, girl ? .054 : .064, .024);
    const light = new T.Color(profile.top).getHSL({}).l > .55;
    const print = fabric(light ? 0x2c3440 : 0xf1ece2, .9, clothNormal, .2);
    patch(print, .285, .345, F - .28, F + .28, .003);
    patch(trim, .303, .327, F - .17, F + .17, .0045);
    band(top, .050, .098, .010);
    band(trim, .050, .056, .0105);
  }

  // Sculpted tapered neck & curved chest-draped IITJ Student ID lanyard (zero protruding straight strips).
  block(spine, face, 0, .492, -.010, girl ? .037 : .047, .122, girl ? .040 : .049, flare);
  if (outfit !== 'kurti' && !cycling && !seated) {
    const lanyardMat = fabric(0x164e63, .62, clothNormal, .2);
    const idCardMat = clothing(0xfaf8f2, soleMat, .35);
    const idAccentMat = fabric(0xe8a336, .48);
    const lanGeo = cachedMaterial('lan:' + girl, () => {
      const lPts = [
        new T.Vector3(girl ? .042 : .050, .448, .022),
        new T.Vector3(girl ? .038 : .044, .426, torsoFront(girl, .426) - .003),
        new T.Vector3(.018, .358, torsoFront(girl, .358) - .005),
        new T.Vector3(0, .295, torsoFront(girl, .295) - .005),
        new T.Vector3(-.018, .358, torsoFront(girl, .358) - .005),
        new T.Vector3(-(girl ? .038 : .044), .426, torsoFront(girl, .426) - .003),
        new T.Vector3(-(girl ? .042 : .050), .448, .022)
      ];
      const g = new T.TubeGeometry(new T.CatmullRomCurve3(lPts), 20, .0038, 6, false);
      sharedGeos.push(g);
      return g;
    });
    block(spine, lanyardMat, 0, 0, 0, 1, 1, 1, lanGeo);
    const cardZ = torsoFront(girl, .266) - .0055;
    const slope = Math.atan2(torsoFront(girl, .288) - torsoFront(girl, .244), .044);
    const badge = new T.Group();
    badge.position.set(0, .266, cardZ);
    badge.rotation.x = slope;
    block(badge, chrome, 0, .026, 0, .009, .009, .006, box);
    block(badge, idCardMat, 0, 0, 0, .032, .044, .0035, box);
    block(badge, idAccentMat, 0, .014, -.0022, .030, .009, .0015, box);
    spine.add(badge);
  }

  const lids = addFaceAndHair(spine, face, hair, profile, cycling, seated);

  if (profile.backpack !== false && pose !== 'car') {
    const bag = fabric(profile.backpack, .78, denimNormal, .28);
    const strapMat = fabric(new T.Color(profile.backpack).lerp(new T.Color(0x8a8f96), .35).getHex(), .85, clothNormal, .24);
    const kw = girl ? .072 : .084, kh = girl ? .115 : .128;
    const packGeo = cachedMaterial('pack:' + girl, () => {
      const packShape = new T.Shape([
        [-kw * .82, kh], [kw * .82, kh], [kw, .02], [kw * .96, -kh], [-kw * .96, -kh], [-kw, .02]
      ].map(([x, y]) => new T.Vector2(x, y)));
      const g = new T.ExtrudeGeometry(packShape, { depth: .048, bevelEnabled: true, bevelThickness: .018, bevelSize: .014, bevelSegments: 3 });
      g.center();
      sharedGeos.push(g);
      return g;
    });
    block(spine, bag, 0, .258, .122, 1, 1, 1, packGeo);
    block(spine, shade, 0, .200, .160, kw * 1.45, .086, .024, box);
    block(spine, grey, 0, .238, .172, kw * 1.15, .008, .008, box);
    block(spine, black, 0, .385, .112, .046, .024, .012, ring);
    for (const sign of [-1, 1]) {
      const front = F + sign * (girl ? .38 : .36), back = sign * .50;
      patch(strapMat, .17, .47, [front - .052, front - .066], [front + .052, front + .066], .009);
      patch(strapMat, .32, .47, back - .066, back + .066, .009);
      block(spine, grey, -sign * (girl ? .048 : .055), .225, torsoFront(girl, .225) - .004, .013, .011, .007, box);
    }
  }

  const longSleeve = outfit === 'jacket' || outfit === 'hoodie' || outfit === 'kurti';
  const sleeve = !girl && outfit === 'jacket' ? innerTee : top;
  const legs = [], arms = [];
  for (const sign of [-1, 1]) {
    const legX = sign * (girl ? .070 : .084);
    const thighMat = skirt || shorts ? face : bottom;
    const thighR = girl ? .070 : bottomStyle === 'cargos' ? .083 : .076;
    const calfR = girl ? .050 : bottomStyle === 'cargos' ? .064 : .058;
    const leg = new T.Group();
    leg.position.set(legX, base + .018, .006);
    model.add(leg);
    const knee = new T.Group();
    knee.position.set(0, -.42, 0);
    leg.add(knee);

    // Seamless anatomical continuous thigh-to-knee-to-ankle geometry (zero hard cylindrical/ball knee breaks).
    const palazzo = bottomStyle === 'palazzo' && !cycling;
    const ankleR = palazzo ? calfR * 1.42 : calfR * .74;
    const legRings = [
      [.048, thighR * .94, thighR * 1.04, -sign * .010, 0, .92],
      [-.035, thighR * 1.02, thighR * 1.08, 0, 0, .96],
      [-.180, thighR * .94, thighR * 1.00, 0, -.002, .99],
      [-.320, thighR * .80, thighR * .86, 0, -.003, .97],
      [-.415, calfR * .98, calfR * 1.02, 0, -.003, .91],
      [-.540, palazzo ? calfR * 1.24 : calfR * 1.04, palazzo ? calfR * 1.28 : calfR * 1.08, 0, .006, .98],
      [-.695, palazzo ? calfR * 1.36 : calfR * .84, palazzo ? calfR * 1.40 : calfR * .88, 0, .003, .97],
      [-.822, ankleR, ankleR * 1.04, 0, 0, .93]
    ];
    const legMesh = block(leg, thighMat, 0, 0, 0, 1, 1, 1, loftLimb(legRings, 22, leg, knee, -.42, .052));
    legMesh.castShadow = true;
    legMesh.userData.weights = limbWeights(leg, knee, -.42, .052);

    if (skirt) {
      const skirtThigh = [
        [.035, thighR * 1.12, thighR * 1.14, 0, 0, .96],
        [-.100, thighR * 1.09, thighR * 1.11, 0, 0, .98],
        [-.210, thighR * 1.04, thighR * 1.06, 0, 0, .94]
      ];
      block(leg, bottom, 0, 0, 0, 1, 1, 1, loftLimb(skirtThigh, 18, leg, knee, -.42, .04, false));
    }
    if (shorts) {
      const shortRings = [
        [.046, thighR * 1.05, thighR * 1.12, -sign * .008, 0, .93],
        [-.060, thighR * 1.08, thighR * 1.14, 0, 0, .99],
        [-.235, thighR * .98, thighR * 1.02, 0, 0, .97],
        [-.252, thighR * .95, thighR * .98, 0, 0, .86]
      ];
      block(leg, bottom, 0, 0, 0, 1, 1, 1, loftLimb(shortRings, 20, leg, knee, -.42, .04, false));
    }
    if (bottomStyle === 'cargos' && !cycling) {
      block(leg, bottom, sign * thighR * .90, -.235, 0, .016, .082, .058, box);
      block(leg, shade, sign * thighR * .92, -.198, 0, .018, .022, .060, box);
    }
    addShoe(knee, shoeMat, girl);
    legs.push({ leg, knee });
    if (sign > 0) {
      if (skirtMesh) skirtMesh.userData.weights = skirtWeights(spine, legs[0].leg, leg);
      if (kurtiMesh) kurtiMesh.userData.weights = skirtWeights(spine, legs[0].leg, leg);
    }

    // Seamless anatomical continuous arm-to-elbow-to-wrist geometry (tucked smoothly into shoulder socket).
    const armX = sign * shoulderW;
    const armR = girl ? .037 : .047;
    const foreR = girl ? .029 : .036;
    const sleeveMat = longSleeve ? sleeve : face;
    const arm = new T.Group();
    arm.position.set(armX, .392, 0);
    spine.add(arm);
    const forearm = new T.Group();
    forearm.position.set(0, -.24, 0);
    arm.add(forearm);

    const aTop = longSleeve ? armR * 1.04 : armR;
    const fTop = longSleeve ? foreR * 1.05 : foreR;
    const armRings = [
      [.026, aTop * .72, aTop * .84, -sign * .020, 0, .90],
      [-.012, aTop * 1.02, aTop * 1.08, -sign * .004, 0, .97],
      [-.110, aTop * .94, aTop * .98, 0, 0, .99],
      [-.235, fTop * .96, fTop * 1.00, 0, .001, .91],
      [-.325, fTop * .98, fTop * 1.02, 0, -.001, .98],
      [-.445, longSleeve ? fTop * .80 : fTop * .74, longSleeve ? fTop * .80 : fTop * .74, 0, 0, .94]
    ];
    const armMesh = block(arm, sleeveMat, 0, 0, 0, 1, 1, 1, loftLimb(armRings, 20, arm, forearm, -.24, .042));
    armMesh.castShadow = true;
    armMesh.userData.weights = limbWeights(arm, forearm, -.24, .042);

    if (longSleeve) {
      const cuff = outfit === 'jacket' ? trim : outfit === 'hoodie' ? shade : trim;
      block(forearm, cuff, 0, -.198, 0, fTop * .86, .030, fTop * .86, rod);
      if (outfit === 'jacket') block(forearm, girl ? innerTee : top, 0, -.194, 0, fTop * .88, .007, fTop * .88, rod);
    } else {
      const shortCap = [
        [.028, armR * .84, armR * .94, -sign * .018, 0, .91],
        [-.015, armR * 1.12, armR * 1.18, -sign * .003, 0, .98],
        [-.112, armR * 1.10, armR * 1.14, 0, 0, .98],
        [-.122, armR * 1.06, armR * 1.10, 0, 0, .86]
      ];
      block(arm, top, 0, 0, 0, 1, 1, 1, loftLimb(shortCap, 18, arm, forearm, -.24, .04, false));
      block(arm, trim, 0, -.119, 0, armR * 1.10, .010, armR * 1.14, rod);
    }
    addHand(forearm, face, girl, sign);
    if (sign < 0) block(forearm, chrome, 0, -.188, 0, foreR * .92, .012, foreR * .92, rod);
    forearm.rotation.x = cycling || seated ? .28 : .16;
    arm.userData.forearm = forearm;
    arms.push(arm);
  }
  model.scale.setScalar(profile.height || 1);
  const props = {};
  if (pose === 'walk') {
    const forearm = arms[0].userData.forearm;
    const teaCup = new T.Group();
    block(teaCup, material(0xc66d3b, .84), 0, 0, 0, .031, .082, .031, taper);
    block(teaCup, material(0x613820, .55), 0, .032, 0, .026, .012, .026, rod);
    teaCup.position.set(.004, -.222, -.026);
    teaCup.rotation.x = Math.PI * .36;
    teaCup.visible = false;
    forearm.add(teaCup);
    props.tea = teaCup;

    const coffeeCup = new T.Group();
    block(coffeeCup, material(0xebe7df, .42, .05), 0, 0, 0, .035, .105, .035, taper);
    block(coffeeCup, material(0x3a2417, .65), 0, .005, 0, .036, .038, .036, rod);
    block(coffeeCup, material(0xf7f5f0, .35), 0, .056, 0, .038, .016, .038, rod);
    block(coffeeCup, material(0x3ec49f, .3), .006, .088, 0, .005, .072, .005, rod).rotation.z = -.18;
    coffeeCup.position.set(.004, -.226, -.028);
    coffeeCup.rotation.x = Math.PI * .34;
    coffeeCup.visible = false;
    forearm.add(coffeeCup);
    props.coffee = coffeeCup;

    const snackPlate = new T.Group();
    block(snackPlate, material(0xf4eee4, .65), 0, 0, 0, .145, .018, .115);
    block(snackPlate, material(0xe3953d, .78), 0, .018, 0, .095, .028, .082);
    block(snackPlate, material(0xd14234, .7), .012, .033, .01, .024, .008, .024);
    snackPlate.position.set(.018, -.215, -.058);
    snackPlate.rotation.x = Math.PI * .46;
    snackPlate.visible = false;
    forearm.add(snackPlate);
    props.snack = snackPlate;

    const phone = new T.Group();
    block(phone, material(0x1b2330, .32, .35), 0, 0, 0, .072, .142, .009);
    block(phone, material(0x7fd8ff, .2, .05), 0, .004, -.0052, .062, .12, .002);
    block(phone, material(0x0b0f14, .3, .2), .018, .056, .0052, .012, .012, .004, rod);
    phone.position.set(.004, -.245, -.03);
    phone.rotation.x = -.2;
    phone.visible = false;
    forearm.add(phone);
    props.selfie = phone;

    const rArm = arms[1].userData.forearm;
    const ringBox = new T.Group();
    block(ringBox, material(0x74142b, .52), 0, 0, 0, .048, .020, .048);
    block(ringBox, material(0x520b1c, .55), 0, .020, .020, .048, .028, .009).rotation.x = -.48;
    block(ringBox, material(0xf7d66b, .22, .88), 0, .014, -.002, .018, .018, .008, ring);
    block(ringBox, new T.MeshBasicMaterial({ color: 0xf0fcff }), 0, .026, -.002, .009, .009, .009, ball);
    ringBox.position.set(0, -.250, -.030);
    ringBox.rotation.x = .22;
    ringBox.visible = false;
    rArm.add(ringBox);
    props.propose = ringBox;

    // Roleplay mission props (delivery parcel, wrench/meter, PHC medkit, clipboard, textbook, broom, racket).
    const parcel = new T.Group();
    block(parcel, rpKraft, 0, 0, 0, .25, .14, .21);
    block(parcel, rpOrange, 0, .052, 0, .256, .042, .216);
    block(parcel, rpPaper, 0, .073, 0, .075, .005, .214);
    parcel.position.set(.105, -.20, -.09);
    parcel.rotation.x = .32;
    parcel.visible = false;
    forearm.add(parcel);
    props.parcel = parcel;

    const wrench = new T.Group();
    block(wrench, chrome, 0, -.02, -.08, .024, .016, .20);
    block(wrench, chrome, 0, -.02, -.17, .058, .016, .046);
    block(wrench, rpTeal, -.016, -.005, -.05, .036, .022, .06);
    wrench.position.set(0, -.23, -.02);
    wrench.visible = false;
    rArm.add(wrench);
    props.wrench = wrench;

    const medkit = new T.Group();
    block(medkit, rpPaper, 0, 0, 0, .22, .16, .085);
    block(medkit, rpRedCross, 0, .01, -.044, .075, .022, .006);
    block(medkit, rpRedCross, 0, .01, -.044, .022, .075, .006);
    block(medkit, black, 0, .095, 0, .09, .024, .024);
    medkit.position.set(.05, -.22, -.06);
    medkit.rotation.set(.3, 0, .12);
    medkit.visible = false;
    forearm.add(medkit);
    props.medkit = medkit;

    const clipboard = new T.Group();
    block(clipboard, rpKraft, 0, 0, 0, .19, .26, .014);
    block(clipboard, rpPaper, 0, -.006, -.009, .165, .22, .004);
    block(clipboard, gold, 0, .112, -.012, .07, .026, .012);
    clipboard.position.set(.02, -.21, -.06);
    clipboard.rotation.set(.78, .12, -.08);
    clipboard.visible = false;
    forearm.add(clipboard);
    props.clipboard = clipboard;

    const book = new T.Group();
    block(book, rpNavy, 0, 0, 0, .19, .25, .032);
    block(book, rpPaper, .005, 0, -.016, .17, .23, .018);
    book.position.set(.04, -.21, -.07);
    book.rotation.set(.84, .18, -.1);
    book.visible = false;
    forearm.add(book);
    props.book = book;

    const broom = new T.Group();
    block(broom, rpKraft, 0, -.12, 0, .022, .95, .022, rod);
    block(broom, rpOrange, 0, -.58, 0, .24, .055, .055);
    block(broom, gold, 0, -.64, 0, .25, .11, .05);
    broom.position.set(0, -.19, -.05);
    broom.rotation.set(.48, 0, .14);
    broom.visible = false;
    rArm.add(broom);
    props.broom = broom;

    const racket = new T.Group();
    block(racket, black, 0, -.12, -.02, .018, .34, .018, rod);
    block(racket, rpTeal, 0, .02, -.02, .024, .12, .024, rod);
    block(racket, rpOrange, 0, -.38, -.02, .18, .22, .016, ring);
    racket.position.set(0, -.21, -.03);
    racket.rotation.set(1.42, 0, 0);
    racket.visible = false;
    rArm.add(racket);
    props.racket = racket;
  }
  rig(model, true, lod);
  return { node: model, spine, legs, arms, base, props, lids, blinkSeed: Math.random() * 9 };
}

export function makeStudent(profile) {
  return person('walk', profile, true);
}

// Natural blinking: a quick close every few seconds, offset per character.
export function blink(actor) {
  if (!actor?.lids) return;
  const t = performance.now() / 1000 + (actor.blinkSeed || 0);
  const closed = t % 3.9 < .12 || (t % 11.3 > 2 && t % 11.3 < 2.1);
  for (const lid of actor.lids) lid.visible = closed;
}

export function animateStudent(actor, phase, motion, gesture = 'idle', beat = 0, side = 1) {
  blink(actor);
  const moving = motion > .06;
  // 0 at a walk, 1 at a full sprint: longer strides, forward lean, bent arms and more bounce.
  const run = moving ? clamp((motion - 3.7) / 2.3, 0, 1) : 0;
  const sway = Math.sin(beat * 1.7 + phase) * .026;
  const twist = moving ? Math.sin(phase) * (.045 + run * .05) : 0;
  actor.spine.rotation.set(moving ? -.03 - run * .13 : 0, sway * .65 + twist, moving ? Math.cos(phase) * (.036 - run * .012) : sway);
  actor.spine.position.y = actor.base + (moving ? 0 : Math.sin(beat * 2.3) * .009);
  actor.node.position.y = moving ? Math.abs(Math.cos(phase)) * (.035 + run * .05) : 0;
  for (const [i, { leg, knee }] of actor.legs.entries()) {
    const swing = moving ? Math.sin(phase + i * Math.PI) * Math.min(.67 + run * .26, motion * .38) : 0;
    leg.position.y = actor.base + .018;
    leg.rotation.set(swing, 0, 0);
    // Negative X rotation bends a downward shin backward at the knee; a runner tucks the trailing heel.
    const tuck = run * Math.max(0, -Math.sin(phase + i * Math.PI + .7)) * 1.05;
    knee.rotation.set(moving ? -Math.max(.04, -swing * .65) - tuck - run * .12 : -.035, 0, 0);
    const arm = actor.arms[i];
    const idleShift = !moving && gesture === 'idle' ? Math.sin(beat * 1.35 + i * Math.PI) * .025 : 0;
    arm.rotation.set(-swing * (.62 + run * .3) + idleShift, 0, (i ? 1 : -1) * (moving ? .12 + run * .05 : .10));
    // Positive X rotation bends a downward forearm forward at the elbow.
    arm.userData.forearm.rotation.x = moving ? .24 + run * 1.05 : gesture === 'idle' ? .18 + Math.sin(beat * 1.7 + i) * .03 : .14;
  }
  const gestureProp = { handoff: 'parcel', inspect: 'clipboard', repair: 'wrench', treat: 'medkit', cleanup: 'broom', study: 'book', badminton: 'racket' };
  const hand = actor.arms[side > 0 ? 0 : 1];
  if (actor.props) {
    const activeProp = gestureProp[gesture] || gesture;
    for (const [kind, mesh] of Object.entries(actor.props)) mesh.visible = kind === activeProp;
  }
  if (gesture === 'chat') {
    const talk = Math.sin(beat * 3.4);
    const alt = Math.cos(beat * 2.2);
    const inSign = side > 0 ? -1 : 1;
    const otherArm = actor.arms[side > 0 ? 1 : 0];
    actor.spine.rotation.y += alt * .08;
    actor.spine.rotation.x -= Math.max(0, talk) * .04;
    hand.rotation.set(.38 + Math.max(0, talk) * .36, inSign * .14, inSign * .12);
    hand.userData.forearm.rotation.x = .86 + alt * .14;
    otherArm.rotation.x = .18 + Math.max(0, -talk) * .16;
    otherArm.userData.forearm.rotation.x = .46;
  }
  if (gesture === 'tea' || gesture === 'coffee') {
    const sip = gesture === 'coffee' ? Math.pow(Math.max(0, Math.sin(beat * 1.65)), 3) * .54
      : Math.pow(Math.max(0, Math.sin(beat * 1.9)), 3) * .58;
    const inSign = side > 0 ? -1 : 1;
    const otherArm = actor.arms[side > 0 ? 1 : 0];
    actor.spine.rotation.x -= sip * .08;
    hand.rotation.set(.34 + sip * .48, inSign * .22, inSign * .08);
    hand.userData.forearm.rotation.x = 1.06 + sip * .34;
    otherArm.userData.forearm.rotation.x = .32;
  }
  if (gesture === 'snack') {
    const bite = Math.pow(Math.max(0, Math.sin(beat * 1.75)), 4) * .46;
    const inSign = side > 0 ? -1 : 1;
    actor.spine.rotation.x -= bite * .07;
    hand.rotation.set(.32 + bite * .44, inSign * .20, inSign * .08);
    hand.userData.forearm.rotation.x = .94 + bite * .28;
  }
  if (gesture === 'wave') {
    const w = Math.min(1, beat * 4.5);
    const waveArm = actor.arms[1];
    actor.spine.rotation.set(-.04 * w, -.06 * w, -.055 * w);
    actor.arms[0].userData.forearm.rotation.x = .28;
    waveArm.rotation.set(.32 * w, -.16 * w, (2.16 + Math.sin(beat * 6.0) * .12) * w);
    waveArm.userData.forearm.rotation.x = (1.06 + Math.sin(beat * 7.8) * .36) * w;
  }
  if (gesture === 'highfive') {
    const p = Math.min(1, beat * 1.9);
    const swing = Math.sin(p * Math.PI);
    const hiArm = actor.arms[1];
    actor.spine.rotation.set(-.07 * swing, .14 * swing, -.05 * swing);
    hiArm.rotation.set(1.08 + swing * 1.12, .14, .18);
    hiArm.userData.forearm.rotation.x = 1.32 - swing * 1.02;
    actor.legs[0].leg.rotation.x = .14 * swing;
    actor.legs[1].leg.rotation.x = -.12 * swing;
  }
  if (gesture === 'dance') {
    const groove = Math.sin(beat * 5.0), groove2 = Math.cos(beat * 2.5);
    actor.node.position.y = Math.abs(groove) * .055;
    actor.spine.rotation.set(-.04 + Math.abs(groove) * .06, groove2 * .24, groove * .09);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      const k = Math.max(0, Math.sin(beat * 5.0 + i * Math.PI));
      leg.rotation.set(k * .28, 0, (i ? 1 : -1) * (.07 + groove * .04));
      knee.rotation.x = -.12 - k * .42;
      actor.arms[i].rotation.set(.92 + Math.sin(beat * 5.0 + i * Math.PI) * .38, (i ? 1 : -1) * .22, (i ? 1 : -1) * .26);
      actor.arms[i].userData.forearm.rotation.x = 1.25 + groove * .18;
    }
  }
  if (gesture === 'cheer') {
    const hop = Math.abs(Math.sin(beat * 6.2));
    const crouch = Math.max(0, .28 - hop) * 1.1;
    actor.node.position.y = Math.max(0, hop - .14) * .13;
    actor.spine.rotation.x = -.09;
    if (!moving) {
      for (const { leg, knee } of actor.legs) {
        leg.rotation.x = .18 * crouch;
        knee.rotation.x = -.38 * crouch;
      }
    }
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.35, 0, (i ? 1 : -1) * (2.52 + Math.sin(beat * 8.6 + i * .7) * .26));
      arm.userData.forearm.rotation.x = .28;
    }
  }
  if (gesture === 'namaste') {
    const bow = Math.min(1, beat * 2.2) * (1 - Math.max(0, (beat - 1.6) * .45));
    actor.spine.rotation.set(-.04 - bow * .18, 0, 0);
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.24, (i ? 1 : -1) * .68, (i ? -1 : 1) * .09);
      arm.userData.forearm.rotation.x = 2.08;
    }
  }
  if (gesture === 'clap') {
    const s = Math.sin(beat * 12);
    const open = Math.pow(.5 + .5 * s, .75);
    actor.node.position.y = Math.max(0, s) * .022;
    actor.spine.rotation.x = -.05;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(1.02, (i ? 1 : -1) * .16, (i ? -1 : 1) * (.56 - open * .28));
      arm.userData.forearm.rotation.x = .72;
    }
  }
  if (gesture === 'fistbump') {
    const punch = Math.pow(Math.max(0, Math.sin(Math.min(beat, 1.3) * Math.PI / 1.3)), .75);
    const bumpArm = actor.arms[1];
    actor.spine.rotation.set(-.06 * punch, .18 * punch, 0);
    actor.legs[0].leg.rotation.x = .16 * punch;
    actor.legs[1].leg.rotation.x = -.14 * punch;
    bumpArm.rotation.set(.92 + punch * .52, .18 * punch, 0);
    bumpArm.userData.forearm.rotation.x = 1.18 - punch * .96;
  }
  if (gesture === 'selfie') {
    const phoneArm = actor.arms[0];
    const peace = actor.arms[1];
    actor.spine.rotation.set(-.04, .12, .06);
    actor.node.position.y = Math.abs(Math.sin(beat * 2.2)) * .014;
    actor.legs[1].leg.rotation.set(.14, 0, .07);
    actor.legs[1].knee.rotation.x = -.28;
    phoneArm.rotation.set(1.86, -.14, -.26);
    phoneArm.userData.forearm.rotation.x = .38;
    peace.rotation.set(.42, .22, .34 + Math.sin(beat * 3) * .04);
    peace.userData.forearm.rotation.x = 1.88;
  }
  if (gesture === 'laugh') {
    const wave = Math.sin(beat * 12);
    actor.spine.rotation.set(.10 + Math.abs(wave) * .08, Math.sin(beat * 3.5) * .08, wave * .04);
    actor.spine.position.y += Math.abs(wave) * .014;
    if (!moving) {
      for (const { leg, knee } of actor.legs) {
        leg.rotation.x = .08;
        knee.rotation.x = -.16;
      }
    }
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.44 + Math.abs(wave) * .06, (i ? 1 : -1) * .22, (i ? -1 : 1) * .16);
      arm.userData.forearm.rotation.x = 1.36;
    }
  }
  if (gesture === 'parcel') {
    const bob = Math.sin(beat * 3.8) * .02;
    actor.spine.rotation.x = Math.min(actor.spine.rotation.x, -.04);
    actor.arms[0].rotation.set(.56 + bob, -.28, .08);
    actor.arms[0].userData.forearm.rotation.x = 1.02;
    actor.arms[1].rotation.set(.56 + bob, .28, -.08);
    actor.arms[1].userData.forearm.rotation.x = 1.02;
  }
  if (gesture === 'handoff') {
    const reach = Math.min(1, beat * 2.2) * (1 - Math.max(0, (beat - 2.4) * .45));
    const sway = Math.sin(beat * 3.1) * .03;
    const nod = beat > 1.0 && beat < 1.9 ? Math.sin((beat - 1.0) / .9 * Math.PI) * .14 : 0;
    actor.spine.rotation.set(-.16 * reach - nod, 0, sway * .5);
    actor.arms[0].rotation.set(.68 + .56 * reach, -.24 * (1 - .45 * reach), .08);
    actor.arms[0].userData.forearm.rotation.x = 1.0 - .62 * reach + sway;
    actor.arms[1].rotation.set(.68 + .56 * reach, .24 * (1 - .45 * reach), -.08);
    actor.arms[1].userData.forearm.rotation.x = 1.0 - .62 * reach + sway;
  }
  if (gesture === 'repair') {
    const crank = Math.sin(beat * 7.2);
    actor.spine.position.y = actor.base - .28;
    actor.spine.rotation.set(-.34, crank * .09, 0);
    actor.legs[0].leg.position.y = actor.base - .28;
    actor.legs[0].leg.rotation.set(1.18, -.05, -.07);
    actor.legs[0].knee.rotation.x = -1.36;
    actor.legs[1].leg.position.y = actor.base - .28;
    actor.legs[1].leg.rotation.set(-.14, 0, .07);
    actor.legs[1].knee.rotation.x = -1.24;
    actor.arms[0].rotation.set(1.06, -.18, .08);
    actor.arms[0].userData.forearm.rotation.x = .82;
    actor.arms[1].rotation.set(1.12 + crank * .22, .16, -.10 - crank * .16);
    actor.arms[1].userData.forearm.rotation.x = .76 - crank * .24;
    return;
  }
  if (gesture === 'treat') {
    const rub = Math.sin(beat * 5.2);
    actor.spine.position.y = actor.base - .34;
    actor.spine.rotation.set(-.32, -.05 + rub * .09, 0);
    actor.legs[0].leg.position.y = actor.base - .34;
    actor.legs[0].leg.rotation.set(1.36, -.05, -.05);
    actor.legs[0].knee.rotation.set(-1.38, 0, 0);
    actor.legs[1].leg.position.y = actor.base - .34;
    actor.legs[1].leg.rotation.set(-.18, 0, .06);
    actor.legs[1].knee.rotation.set(-1.32, 0, 0);
    actor.arms[0].rotation.set(.74, -.22, .12);
    actor.arms[0].userData.forearm.rotation.x = .94;
    actor.arms[1].rotation.set(1.22 + rub * .20, .20, -.08 - rub * .14);
    actor.arms[1].userData.forearm.rotation.x = .46 + rub * .22;
    return;
  }
  if (gesture === 'inspect') {
    const scan = Math.sin(beat * 1.8);
    const write = Math.sin(beat * 6.4);
    actor.spine.rotation.y += scan * .22;
    actor.spine.rotation.x = Math.min(actor.spine.rotation.x, -.06);
    actor.arms[0].rotation.set(.72, -.24, .08);
    actor.arms[0].userData.forearm.rotation.x = 1.14;
    actor.arms[1].rotation.set(.78 + write * .09, .34 + write * .08, -.10);
    actor.arms[1].userData.forearm.rotation.x = 1.22 + write * .18;
  }
  if (gesture === 'cleanup') {
    const sweep = Math.sin(beat * 4.6);
    actor.spine.rotation.set(-.24, sweep * .28, sweep * .06);
    if (!moving) {
      actor.legs[0].leg.rotation.set(.20, 0, -.09);
      actor.legs[0].knee.rotation.x = -.22;
      actor.legs[1].leg.rotation.set(-.18, 0, .09);
      actor.legs[1].knee.rotation.x = -.18;
    }
    actor.arms[0].rotation.set(.74 + sweep * .24, -.24, .08);
    actor.arms[0].userData.forearm.rotation.x = .64;
    actor.arms[1].rotation.set(.62 - sweep * .28, .20 - sweep * .22, -.12);
    actor.arms[1].userData.forearm.rotation.x = .52;
  }
  if (gesture === 'study') {
    const flip = Math.pow(Math.max(0, Math.sin(beat * 1.6)), 4);
    actor.spine.rotation.set(-.14 - flip * .05, Math.sin(beat * .9) * .06, 0);
    actor.arms[0].rotation.set(.68, -.24, .08);
    actor.arms[0].userData.forearm.rotation.x = 1.24;
    actor.arms[1].rotation.set(.64 + flip * .26, .30, -.08);
    actor.arms[1].userData.forearm.rotation.x = 1.28 - flip * .32;
  }
  if (gesture === 'badminton') {
    const swing = Math.sin(beat * 5.8);
    actor.node.position.y = Math.abs(Math.cos(beat * 2.9)) * .055;
    actor.spine.rotation.set(-.12 + swing * .16, -swing * .42, .08);
    if (!moving) {
      actor.legs[0].leg.rotation.set(.22 - swing * .14, 0, -.09);
      actor.legs[0].knee.rotation.x = -.24;
      actor.legs[1].leg.rotation.set(-.18 + swing * .14, 0, .09);
      actor.legs[1].knee.rotation.x = -.20;
    }
    actor.arms[0].rotation.set(.54, -.14, -.26);
    actor.arms[0].userData.forearm.rotation.x = .92;
    actor.arms[1].rotation.set(1.56 + swing * 1.08, .22 + swing * .26, .24 - swing * .26);
    actor.arms[1].userData.forearm.rotation.x = .58 - swing * .38;
  }
  if (gesture === 'injured') {
    const wave = Math.sin(beat * 4.4);
    actor.spine.position.y = actor.base - .36;
    actor.spine.rotation.set(-.18, .10, .09);
    actor.legs[0].leg.position.y = actor.base - .36;
    actor.legs[0].leg.rotation.set(1.38, -.06, -.08);
    actor.legs[0].knee.rotation.x = -.32;
    actor.legs[1].leg.position.y = actor.base - .36;
    actor.legs[1].leg.rotation.set(.92, .08, .14);
    actor.legs[1].knee.rotation.x = -1.38;
    actor.arms[0].rotation.set(.92, .22, -.10);
    actor.arms[0].userData.forearm.rotation.x = .84;
    actor.arms[1].rotation.set(1.42 + wave * .26, 0, .74 + wave * .18);
    actor.arms[1].userData.forearm.rotation.x = .48;
    return;
  }
  if (gesture === 'pair') hand.rotation.z = side * .19;
  if (gesture === 'hug') {
    const squeeze = Math.min(1, beat * 2.2), pulse = Math.sin(beat * 2.8) * .03;
    const s = side >= 0 ? 1 : -1;
    actor.spine.rotation.set((-.14 - pulse) * squeeze, .14 * s * squeeze, .13 * s * squeeze);
    actor.arms[0].rotation.set(1.38 * squeeze, -.44 * squeeze, -.12);
    actor.arms[0].userData.forearm.rotation.x = .94;
    actor.arms[1].rotation.set(1.56 * squeeze, .48 * squeeze, .16);
    actor.arms[1].userData.forearm.rotation.x = .98;
    actor.legs[0].leg.rotation.set(-.06, 0, -.04);
    actor.legs[1].leg.rotation.set(.08, 0, .04);
  }
  if (gesture === 'kiss') {
    const lean = Math.sin(Math.min(1, beat / 2.2) * Math.PI);
    const s = side >= 0 ? 1 : -1;
    if (actor.lids && lean > .28) for (const lid of actor.lids) lid.visible = true;
    actor.node.position.y = .020 * lean;
    actor.spine.rotation.set(-.22 * lean, -.06 * lean * s, .08 * lean * s);
    actor.legs[0].leg.rotation.set(.08 * lean, 0, -.03);
    actor.legs[1].leg.rotation.set(-.06 * lean, 0, .03);
    actor.arms[0].rotation.set(.86 * lean, -.44 * lean, -.16 * lean);
    actor.arms[0].userData.forearm.rotation.x = .68 * lean;
    actor.arms[1].rotation.set(1.24 * lean, .38 * lean, .14 * lean);
    actor.arms[1].userData.forearm.rotation.x = .82 * lean;
  }
  if (gesture === 'propose') {
    const p = Math.min(1, beat / .28);
    const e = p * p * (3 - 2 * p);
    actor.spine.position.y = actor.base - .37 * e;
    actor.spine.rotation.set(-.08 * e, -.08 * e, 0);
    actor.legs[0].leg.position.y = actor.base - .38 * e;
    actor.legs[0].leg.rotation.set(1.48 * e, -.06 * e, -.04 * e);
    actor.legs[0].knee.rotation.set(-1.48 * e, 0, 0);
    actor.legs[1].leg.position.y = actor.base - .38 * e;
    actor.legs[1].leg.rotation.set(-.18 * e, 0, .05 * e);
    actor.legs[1].knee.rotation.set(-1.36 * e, 0, 0);
    actor.arms[1].rotation.set(1.18 * e, .14 * e, -.06 * e);
    actor.arms[1].userData.forearm.rotation.x = .34 * e;
    actor.arms[0].rotation.set(.74 * e, -.16 * e, -.08 * e);
    actor.arms[0].userData.forearm.rotation.x = .78 * e;
    return;
  }
  if (gesture === 'punch') {
    const t = Math.min(1, beat / .50);
    const wind = Math.sin(clamp(t / .24, 0, 1) * Math.PI);
    const snap = Math.sin(clamp((t - .14) / .44, 0, 1) * Math.PI);
    const fade = 1 - clamp((t - .68) / .32, 0, 1);
    actor.spine.rotation.set(
      (moving ? actor.spine.rotation.x : -.08 * fade) - .14 * snap,
      (moving ? actor.spine.rotation.y : 0) - .34 * wind + .66 * snap,
      (moving ? actor.spine.rotation.z : 0) - .06 * snap
    );
    actor.arms[0].rotation.set(1.28 * fade, -.38 * fade, -.16 * fade);
    actor.arms[0].userData.forearm.rotation.x = 1.62 * fade;
    actor.arms[1].rotation.set((.95 - .45 * wind) * fade + .72 * snap, -.24 * wind + .26 * snap, .12 * fade);
    actor.arms[1].userData.forearm.rotation.x = (1.52 - 1.44 * snap) * fade;
    if (!moving) {
      actor.legs[0].leg.rotation.x = (.28 + .08 * snap) * fade;
      actor.legs[0].knee.rotation.x = -.20 * fade;
      actor.legs[1].leg.rotation.x = (-.24 - .06 * snap) * fade;
      actor.legs[1].knee.rotation.x = -.20 * fade;
    }
  }
  if (gesture === 'kick') {
    const t = Math.min(1, beat / .58);
    const chamber = Math.sin(clamp(t / .36, 0, 1) * Math.PI);
    const snap = Math.pow(Math.sin(clamp((t - .12) / .52, 0, 1) * Math.PI), .82);
    const fade = 1 - clamp((t - .68) / .32, 0, 1);
    const kickBlend = moving ? clamp(Math.sin(clamp(t / .88, 0, 1) * Math.PI) * 1.45, 0, 1) : 1;
    const baseR = actor.legs[1].leg.rotation.x, baseRK = actor.legs[1].knee.rotation.x;
    const kickLegX = 1.66 * snap + .64 * chamber * (1 - snap);
    const kickKneeX = -1.46 * chamber * (1 - snap * .92) - .06 * fade;
    if (moving) actor.node.position.y += .055 * snap;
    actor.spine.rotation.set(
      (moving ? actor.spine.rotation.x * .5 : 0) + .22 * snap,
      -.40 * snap,
      .22 * snap
    );
    actor.legs[1].leg.rotation.set(
      moving ? baseR + (kickLegX - baseR) * kickBlend : kickLegX,
      -.16 * snap,
      .20 * snap
    );
    actor.legs[1].knee.rotation.x = moving ? baseRK + (kickKneeX - baseRK) * kickBlend : kickKneeX;
    if (!moving) {
      actor.legs[0].leg.rotation.x = -.12 * snap;
      actor.legs[0].knee.rotation.x = -.16 * snap;
    }
    actor.arms[0].rotation.set(1.22 * fade, -.28 * fade, -.20 * fade);
    actor.arms[0].userData.forearm.rotation.x = 1.45 * fade;
    actor.arms[1].rotation.set(.96 * fade, .20 * fade, (.26 + .18 * snap) * fade);
    actor.arms[1].userData.forearm.rotation.x = 1.38 * fade;
  }
  if (gesture === 'slap') {
    const t = Math.min(1, beat / .52);
    const wind = Math.sin(clamp(t / .28, 0, 1) * Math.PI);
    const whip = Math.sin(clamp((t - .16) / .44, 0, 1) * Math.PI);
    const fade = 1 - clamp((t - .66) / .34, 0, 1);
    actor.spine.rotation.set(
      (moving ? actor.spine.rotation.x : 0) - .10 * whip,
      -.34 * wind + .64 * whip,
      .08 * whip
    );
    actor.arms[0].rotation.set(.78 * fade, -.22 * fade, -.18 * fade);
    actor.arms[0].userData.forearm.rotation.x = 1.15 * fade;
    actor.arms[1].rotation.set(1.26 * fade, -.58 * wind + .96 * whip, .68 * wind - .24 * whip);
    actor.arms[1].userData.forearm.rotation.x = (.74 - .58 * whip) * fade;
    if (!moving) {
      actor.legs[0].leg.rotation.x = .22 * fade;
      actor.legs[1].leg.rotation.x = -.18 * fade;
    }
  }
  if (gesture === 'hit') {
    const recoil = Math.sin(Math.min(1, beat / .44) * Math.PI);
    actor.spine.rotation.set(.36 * recoil, .24 * recoil, .16 * recoil);
    if (!moving) {
      actor.node.position.y = -.04 * recoil;
      actor.legs[0].leg.rotation.x = -.20 * recoil;
      actor.legs[1].leg.rotation.x = .24 * recoil;
      actor.legs[1].knee.rotation.x = -.24 * recoil;
    }
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.94 * recoil, 0, (i ? 1 : -1) * .52 * recoil);
      arm.userData.forearm.rotation.x = 1.24 * recoil;
    }
  }
  if (gesture === 'ko') {
    const f = Math.min(1, beat / .40);
    const ease = f * f * (3 - 2 * f);
    if (actor.lids && ease > .35) for (const lid of actor.lids) lid.visible = true;
    actor.node.position.y = .14 * ease;
    actor.spine.position.y = actor.base - .74 * ease;
    actor.spine.rotation.set(1.46 * ease, 0, .14 * ease);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      leg.position.y = actor.base - .72 * ease;
      leg.rotation.set(1.42 * ease, 0, (i ? 1 : -1) * .20 * ease);
      knee.rotation.x = -.26 * ease;
      actor.arms[i].rotation.set(.18 * ease, 0, (i ? 1 : -1) * 1.26 * ease);
      actor.arms[i].userData.forearm.rotation.x = .24 * ease;
    }
    return;
  }
  if (gesture === 'carry-host') {
    actor.spine.rotation.x = -.06;
    actor.arms[0].rotation.set(.18, 0, -.14);
    actor.arms[0].userData.forearm.rotation.x = .38;
    actor.arms[1].rotation.set(.08, .68, .45);
    actor.arms[1].userData.forearm.rotation.x = 1.32;
  }
  if (gesture === 'carry-back') {
    actor.spine.rotation.x = -.14;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(-.58, 0, (i ? 1 : -1) * .22);
      arm.userData.forearm.rotation.x = 1.38;
    }
  }
  if (gesture === 'carried-shoulder') {
    actor.node.position.y = .43;
    actor.spine.position.y = actor.base;
    actor.spine.rotation.set(1.56, 0, -.05);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      leg.position.y = actor.base;
      leg.rotation.set(.54, 0, (i ? 1 : -1) * .04);
      knee.rotation.set(-.64, 0, 0);
      actor.arms[i].rotation.set(-.28, 0, (i ? 1 : -1) * .12);
      actor.arms[i].userData.forearm.rotation.x = .38;
    }
    return;
  }
  if (gesture === 'piggyback') {
    actor.node.position.y = .14;
    actor.spine.position.y = actor.base;
    actor.spine.rotation.set(-.18, 0, 0);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      const sideSign = i ? 1 : -1;
      leg.position.y = actor.base;
      leg.rotation.set(1.16, 0, sideSign * .28);
      knee.rotation.set(-1.36, 0, -sideSign * .16);
      actor.arms[i].rotation.set(1.22, -sideSign * .28, -sideSign * .12);
      actor.arms[i].userData.forearm.rotation.x = 1.05;
    }
    return;
  }
  if (gesture === 'pillion' || gesture === 'cycle-pillion') {
    const onScooter = gesture === 'pillion';
    actor.node.position.y = onScooter ? .20 : .12;
    actor.spine.position.y = actor.base - (onScooter ? .18 : .22);
    actor.spine.rotation.x = onScooter ? -.14 : -.16;
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      const sideSign = i ? 1 : -1;
      leg.position.y = actor.base - (onScooter ? .15 : .19);
      // Straddle outward past the rear body/wheel, then bend knees down to footrests.
      leg.rotation.set(onScooter ? .82 : .88, 0, sideSign * (onScooter ? .56 : .34));
      knee.rotation.set(onScooter ? -1.06 : -1.16, 0, -sideSign * (onScooter ? .36 : .18));
      actor.arms[i].rotation.set(onScooter ? .78 : .74, 0, (i ? -1 : 1) * .12);
      actor.arms[i].userData.forearm.rotation.x = .52;
    }
    return;
  }
  if (gesture === 'sit' || gesture === 'car-seat') {
    if (gesture === 'car-seat') {
      actor.node.position.y = .33;
      actor.spine.position.y -= .26;
      for (const [i, arm] of actor.arms.entries()) {
        arm.rotation.set(.62, 0, (i ? -1 : 1) * .08);
        arm.userData.forearm.rotation.x = .66;
      }
    } else {
      actor.spine.position.y -= .42;
      actor.spine.rotation.x = -.08;
      for (const [i, arm] of actor.arms.entries()) {
        arm.rotation.set(.44, (i ? 1 : -1) * .18, (i ? 1 : -1) * .08);
        arm.userData.forearm.rotation.x = .82;
      }
    }
    for (const { leg, knee } of actor.legs) {
      leg.position.y = actor.base - (gesture === 'car-seat' ? .24 : .39);
      leg.rotation.x = 1.24;
      knee.rotation.x = -1.26;
    }
  } else {
    for (const { leg } of actor.legs) leg.position.y = actor.base + .018;
  }
}

function makeCycle(parked = false, profile = {}) {
  const model = new T.Group();
  const paint = red.clone();
  const wheels = [];
  for (const z of [-.61, .61]) {
    const holder = new T.Group();
    holder.position.set(0, .347, z);
    const wheel = new T.Group();
    holder.add(wheel);
    model.add(holder);
    const tire = new T.Mesh(new T.TorusGeometry(.315, .026, 7, 23), rubber);
    tire.rotation.y = Math.PI / 2;
    wheel.add(tire);
    const rim = new T.Mesh(new T.TorusGeometry(.286, .014, 6, 20), grey);
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      bar(wheel, chrome, [0, 0, 0], [0, Math.cos(a) * .286, Math.sin(a) * .286], .0045);
    }
    wheels.push({ holder, wheel, front: z < 0 });
  }
  const frame = [[0, .42, .07], [0, .88, .26], [0, .78, -.43], [0, .347, .61]];
  for (const [a, b] of [[0, 1], [0, 2], [1, 2], [1, 3], [0, 3]]) bar(model, paint, frame[a], frame[b], .025);
  const bars = new T.Group();
  bars.position.set(0, .78, -.43);
  bar(bars, grey, [0, 0, 0], [0, -.433, -.18], .024);
  bar(bars, grey, [0, 0, 0], [0, .20, -.08], .021);
  bar(bars, black, [-.26, .21, -.10], [.26, .21, -.10], .024);
  for (const sign of [-1, 1]) block(bars, rubber, sign * .22, .21, -.10, .09, .030, .030, rod).rotation.z = Math.PI / 2;
  model.add(bars);
  const crank = new T.Group();
  crank.position.set(0, .42, .07);
  block(crank, grey, 0, 0, 0, .03, .11, .11, rod).rotation.z = Math.PI / 2;
  for (const sign of [-1, 1]) {
    bar(crank, chrome, [sign * .05, 0, 0], [sign * .09, sign * .15, 0], .012);
    block(crank, black, sign * .13, sign * .15, 0, .065, .018, .085);
  }
  model.add(crank);
  // Rear carrier rack for a second campus rider.
  block(model, black, 0, .77, .53, .17, .025, .36);
  for (const sign of [-1, 1]) bar(model, grey, [sign * .065, .76, .66], [sign * .045, .36, .61], .012);
  block(model, black, 0, .91, .25, .21, .045, .27, ball);
  const rider = parked ? null : person('cycle', profile);
  if (rider) model.add(rider.node);
  else bar(model, black, [0, .36, .19], [.21, .026, .25], .014);
  return { node: model, wheels, bars, crank, rider, body: model, paint, owned: [paint] };
}

function makeScooter(parked = false, profile = {}) {
  const model = new T.Group();
  const paint = material(0x35a3a1, .29, .22);
  const tail = redLight.clone();
  const wheels = [];
  for (const z of [-.64, .64]) {
    const holder = new T.Group();
    holder.position.set(0, .26, z);
    const wheel = new T.Group();
    const tire = block(wheel, rubber, 0, 0, 0, .258, .115, .258, rod);
    tire.rotation.z = Math.PI / 2;
    const rim = block(wheel, chrome, 0, 0, 0, .157, .122, .157, rod);
    rim.rotation.z = Math.PI / 2;
    holder.add(wheel);
    model.add(holder);
    wheels.push({ holder, wheel, front: z < 0 });
  }
  bodyProfile(model, paint, [[-.88, .49], [-.74, .74], [-.49, 1.01], [-.31, 1.03],
    [-.25, .39], [.65, .35], [.86, .43], [.83, .27], [-.68, .25]], .38);
  bodyProfile(model, paint, [[.11, .51], [.28, .76], [.68, .77], [.86, .65], [.91, .48]], .56);
  block(model, black, 0, .81, .40, .42, .13, .66, ball);
  block(model, black, 0, .38, -.09, .38, .055, .55);
  for (const sign of [-1, 1]) block(model, chrome, sign * .27, .35, .42, .08, .020, .06);
  block(model, tail, 0, .64, .856, .23, .071, .06, ball);
  block(model, chrome, 0, .52, .89, .16, .075, .025);
  bar(model, grey, [.0, .36, -.56], [.0, .92, -.48], .047);
  const bars = new T.Group();
  bars.position.set(0, .92, -.48);
  bar(bars, grey, [0, 0, 0], [0, .18, .03], .042);
  bar(bars, black, [-.30, .17, .05], [.30, .17, .05], .028);
  block(bars, whiteLight, 0, .09, -.088, .24, .112, .071, ball);
  for (const sign of [-1, 1]) {
    block(bars, rubber, sign * .26, .17, .05, .10, .034, .034, rod).rotation.z = Math.PI / 2;
    bar(bars, grey, [sign * .24, .17, .05], [sign * .31, .37, .03], .014);
    block(bars, black, sign * .33, .38, .03, .089, .046, .038, ball);
  }
  model.add(bars);
  const rider = parked ? null : person('scooter', profile);
  if (rider) {
    rider.node.position.z = .22;
    model.add(rider.node);
  } else {
    bar(model, black, [0, .32, .20], [.27, .02, .30], .017);
  }
  return { node: model, wheels, bars, rider, body: model, paint, tail, owned: [paint, tail] };
}

function applyVehicleColor(asset, color) {
  if (color === undefined || !asset.paint) return;
  asset.paint.color.setHex(color);
  if (asset.trim) asset.trim.color.copy(asset.paint.color).multiplyScalar(.67);
}

export function parkedVehicle(mode, color) {
  const asset = mode === 'car' ? makeCar(null) : mode === 'scooter' ? makeScooter(true) : makeCycle(true);
  applyVehicleColor(asset, color);
  return bakeStatic(asset.node);
}

// A parked vehicle never moves its parts, so all of them are baked into a few vertex-coloured meshes
// (one per material family; glass, lamps and textured parts keep their own material). A car drops
// from about 60 draw calls to under ten.
function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const toRoot = new T.Matrix4().copy(root.matrixWorld).invert();
  const meshes = [];
  for (const [target, parts] of bucketParts(root, 'static')) {
    const color = colorMode(target, parts);
    const withUv = parts.every(part => part.geometry.attributes.uv);
    const mesh = new T.Mesh(mergeParts(parts, toRoot, color, withUv, null), target);
    mesh.castShadow = parts.some(part => part.castShadow);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    meshes.push(mesh);
  }
  for (const child of [...root.children]) root.remove(child);
  for (const mesh of meshes) root.add(mesh);
  return root;
}

function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(22,18,12,.68)');
  gradient.addColorStop(.47, 'rgba(24,20,14,.44)');
  gradient.addColorStop(1, 'rgba(24,20,14,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .101;
  return mesh;
}

export function disposeStudent(actor) {
  disposeAsset(actor);
}
function disposeAsset(asset) {
  if (!asset) return;
  asset.node.removeFromParent();
  asset.node.traverse(node => {
    if (node.geometry && !sharedGeos.includes(node.geometry)) node.geometry.dispose();
    node.skeleton?.dispose();
  });
  for (const mat of asset.owned || []) mat.dispose();
}

// Snapshot of the joints an animation pose writes, so a new pose can fade in from the old one.
function captureRig(actor) {
  const values = [actor.node.position.y, actor.spine.position.y, actor.spine.rotation.x, actor.spine.rotation.y, actor.spine.rotation.z];
  for (const { leg, knee } of actor.legs) values.push(leg.rotation.x, leg.rotation.y, leg.rotation.z, leg.position.y, knee.rotation.x, knee.rotation.z);
  for (const arm of actor.arms) values.push(arm.rotation.x, arm.rotation.y, arm.rotation.z, arm.userData.forearm.rotation.x);
  return values;
}

function blendRig(actor, from, k) {
  let i = 0;
  const mix = (target, key) => { target[key] = from[i] + (target[key] - from[i]) * k; i++; };
  mix(actor.node.position, 'y');
  mix(actor.spine.position, 'y');
  mix(actor.spine.rotation, 'x');
  mix(actor.spine.rotation, 'y');
  mix(actor.spine.rotation, 'z');
  for (const { leg, knee } of actor.legs) {
    mix(leg.rotation, 'x'); mix(leg.rotation, 'y'); mix(leg.rotation, 'z'); mix(leg.position, 'y');
    mix(knee.rotation, 'x'); mix(knee.rotation, 'z');
  }
  for (const arm of actor.arms) {
    mix(arm.rotation, 'x'); mix(arm.rotation, 'y'); mix(arm.rotation, 'z'); mix(arm.userData.forearm.rotation, 'x');
  }
}

export class Player {
  constructor(scene, spawn, profile = {}) {
    this.root = new T.Group();
    this.shadow = contactShadow();
    this.profile = normalizeProfile(profile);
    this.profileKey = JSON.stringify(this.profile);
    // Only the look in use is built straight away; the others follow in spare moments (prepare()) or
    // when first needed. Building all four took a good part of the start-up on a phone.
    this.assets = {};
    this.profileAt = 0;
    this.root.add(this.shadow);
    scene.add(this.root);
    this.phase = 0;
    this.stride = 0;
    this.emote = 'none';
    this.emoteBeat = 0;
    this.gesture = null;
    this.poseKey = '';
    this.blendFrom = null;
    this.blendT = 0;
    this.animDt = 1 / 60;
    this.elevation = 0;
    this.roll = 0;
    this.travel = 0;
    this.hit = 0;
    this.setMode(spawn.mode || 'walk');
    this.moveTo(spawn);
  }

  setProfile(rawProfile) {
    const next = normalizeProfile(rawProfile);
    const key = JSON.stringify(next);
    if (key === this.profileKey) return;
    this.profile = next;
    this.profileKey = key;
    this.profileAt = performance.now();
    for (const asset of Object.values(this.assets)) disposeAsset(asset);
    this.assets = {};
    applyVehicleColor(this.asset(this.mode), this.color);
  }

  // The avatar for a mode (walk, cycle, scooter, car), built now if it hasn't been yet.
  asset(mode) {
    if (!this.assets[mode]) {
      const asset = mode === 'car' ? rigAsset(makeCar(this.profile))
        : mode === 'cycle' ? rigAsset(makeCycle(false, this.profile))
        : mode === 'scooter' ? rigAsset(makeScooter(false, this.profile))
        : person('walk', this.profile);
      asset.node.visible = mode === this.mode;
      this.root.add(asset.node);
      this.assets[mode] = asset;
    }
    return this.assets[mode];
  }

  // Build one avatar not yet made, so switching to it later is instant. Call when there is time to spare;
  // waits a moment after a change of look, while the player may still be trying others. True if it built one.
  prepare() {
    if (performance.now() - this.profileAt < 1200) return false;
    const missing = ['walk', 'car', 'cycle', 'scooter'].find(mode => !this.assets[mode]);
    if (!missing) return false;
    this.asset(missing);
    return true;
  }

  setEmote(emote) {
    this.emote = emote || 'none';
    this.emoteBeat = 0;
  }

  setMode(mode, color) {
    this.mode = mode;
    this.speed = this.steer = this.slip = this.roll = this.yawRate = 0;
    if (mode !== 'walk') {
      this.elevation = 0;
      if (this.emote !== 'none') this.emote = 'none';
    }
    this.color = color;
    this.asset(mode);
    for (const [id, { node }] of Object.entries(this.assets)) node.visible = id === mode;
    applyVehicleColor(this.assets[mode], color);
    this.shadow.scale.set(mode === 'car' ? 3.7 : 1.48, mode === 'car' ? 5.9 : mode === 'walk' ? 1.43 : 2.65, 1);
  }

  moveTo(point) {
    this.x = point.x;
    this.z = point.z;
    this.elevation = Number.isFinite(point.elevation) ? point.elevation : 0;
    this.yaw = point.yaw;
    this.walkDirection = point.yaw;
    this.speed = this.steer = this.slip = this.roll = this.yawRate = 0;
    this.stride = 0;
    this.sync(0, 0, false);
  }

  update(dt, input, campus) {
    this.animDt = dt;
    const config = modes[this.mode];
    // A touch joystick supplies analog axes (-1…1); keys fall back to on/off.
    const motion = Number.isFinite(input.motion) ? clamp(input.motion, -1, 1) : Number(!!input.forward) - Number(!!input.back);
    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : Number(!!input.right) - Number(!!input.left);
    const onFoot = this.mode === 'walk';
    const intent = onFoot ? Math.min(1, Math.hypot(motion, steer)) : motion;
    // On foot, a part-way push walks slower; most of the stick's travel already reaches full pace.
    const pace = onFoot ? Math.min(1, intent * 1.3) : 1;
    const surface = campus.surface(this.x, this.z).name;
    const size = Math.abs(this.speed);
    const hard = this.mode === 'car' || this.mode === 'scooter';
    // Sand, grass and dirt tracks no longer cap speed; only motor vehicles on narrow footpaths are held back.
    const traction = onFoot ? 1 : surface === 'PATH' && hard ? .40 : 1;
    // Steering hard at speed lowers the speed the vehicle can hold, so it settles into a tighter arc.
    const cornering = onFoot ? 1 : 1 - config.corner * Math.abs(this.steer) * Math.min(1, size / config.speed);
    const max = (input.boost ? config.boost : config.speed) * traction * cornering;
    const directionChange = !onFoot && intent * this.speed < -.34;
    const target = input.brake || directionChange ? 0 : intent > 0 ? max * pace : intent < 0 ? -config.reverse : 0;
    const power = Math.max(.24, 1 - size / Math.max(max, .1) * .70);
    const rate = input.brake || directionChange ? config.brake :
      intent ? Math.abs(target) < size ? config.drag + 2 : config.accel * (onFoot ? 1 : power) : config.drag;
    this.speed += clamp(target - this.speed, -rate * dt, rate * dt);

    const yawBefore = this.yaw;
    if (onFoot) {
      if (intent) this.walkDirection = (input.walkHeading ?? this.yaw) + Math.atan2(steer, motion);
      this.yaw += turnTo(this.yaw, this.walkDirection) * (1 - Math.exp(-dt * 13));
    } else {
      // Keys are on or off, so the wheel turns progressively: quickly at low speed for tight manoeuvres,
      // more gently at speed so a tap is a small correction. Letting go, or swinging to the other side,
      // recentres faster than it turns in.
      const sensitivity = clamp(Number(input.steerSensitivity) || 1, .5, 1.6);
      const pace = Math.min(1, size / config.speed);
      const recentring = Math.abs(steer) < Math.abs(this.steer) || steer * this.steer < 0;
      const wheelRate = (recentring ? config.steerOut : config.steerIn * (1 - config.calm * pace) * sensitivity) * dt;
      this.steer += clamp(steer - this.steer, -wheelRate, wheelRate);
      const grip = config.grip * (surface === 'DESERT' ? .86 : 1);
      const angle = this.steer * config.steering * (.75 + .25 * sensitivity) / (1 + size * size * config.fade);
      // Braking hard while steering swings the car's tail round for a tighter turn.
      const handbrake = input.brake && this.mode === 'car' && size > 5;
      const yawTarget = clamp(this.speed / config.base * Math.tan(angle), -config.maxYaw, config.maxYaw) * (handbrake ? 1.3 : 1);
      // The vehicle settles into a turn over a fraction of a second rather than snapping to it.
      this.yawRate += (yawTarget - this.yawRate) * (1 - Math.exp(-dt * config.yawLag));
      this.yaw += this.yawRate * dt;
      const lateral = -this.yawRate * size * (handbrake ? .10 : .03);
      this.slip += (lateral - this.slip) * (1 - Math.exp(-dt * grip));
    }

    // A car is checked at its centre and at two circles over its front and rear axles.
    // `reach` shortens the end circles (1 = the full car); `skip` ignores an end (front, rear).
    const endsClear = (x, z, yaw, reach = 1, skip = null) => {
      if (this.mode !== 'car') return true;
      const s = Math.sin(yaw), c = Math.cos(yaw), radius = .84 * reach;
      for (const [k, sign] of [[0, 1], [1, -1]]) {
        if (skip?.[k]) continue;
        const tx = x + s * sign * 1.17, tz = z - c * sign * 1.17;
        if (campus.blocked(tx, tz, radius, 0) || this.obstacleAt?.(tx, tz, radius)) return false;
      }
      return true;
    };
    // Turning in place is checked too: a nose or tail swung into a wall would leave the car wedged, unable
    // to go either way. Such a turn simply doesn't happen.
    // While working free of a wedge (below) the same goes for the smaller circles used then.
    if (this.mode === 'car' && this.yaw !== yawBefore) {
      const reach = this.pinned > 20 || !endsClear(this.x, this.z, yawBefore) ? .6 : 1;
      if (endsClear(this.x, this.z, yawBefore, reach) && !endsClear(this.x, this.z, this.yaw, reach)) {
        this.yaw = yawBefore;
        this.yawRate = 0;
      }
    }
    // If the car is wedged anyway (placed against a wall, or nose and tail touching two walls in a tight
    // corner, so it can go neither way), its ends are checked with smaller circles until it is moving
    // freely again: it can always drive or reverse out, and its bumpers sink no more than ~0.4 m into a wall.
    const wedged = this.mode === 'car' && (!endsClear(this.x, this.z, this.yaw) || this.pinned > 20);
    // An end already inside something (the car was put there) is left out until it is clear again.
    const buried = wedged ? [0, 1].map(k => !endsClear(this.x, this.z, this.yaw, .6, [k === 1, k === 0])) : null;
    const direction = onFoot ? this.walkDirection : this.yaw;
    const sine = Math.sin(direction), cosine = Math.cos(direction);
    const dx = (sine * this.speed + cosine * this.slip) * dt;
    const dz = (-cosine * this.speed + sine * this.slip) * dt;
    const canMove = (x, z) => {
      const nextY = onFoot && campus.elevation ? campus.elevation(x, z, this.elevation) : 0;
      if (!campus.inside(x, z) || campus.blocked(x, z, config.radius, nextY) || this.obstacleAt?.(x, z, config.radius)) return false;
      return endsClear(x, z, direction, wedged ? .6 : 1, buried);
    };
    let moved = 0;
    if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
      if (canMove(this.x + dx, this.z + dz)) {
        this.x += dx;
        this.z += dz;
        moved = Math.hypot(dx, dz);
      } else if (canMove(this.x + dx, this.z)) {
        this.x += dx;
        moved = Math.abs(dx);
      } else if (canMove(this.x, this.z + dz)) {
        this.z += dz;
        moved = Math.abs(dz);
      } else {
        if (Math.abs(this.speed) > 2) this.hit = Math.abs(this.speed);
        this.speed *= .18;
        this.slip = 0;
        this.yawRate *= .5;
      }
      // Scraping along a wall costs speed steadily, whatever the frame rate, instead of stopping dead.
      if (!onFoot && moved < Math.hypot(dx, dz) * .85) this.speed *= Math.exp(-dt * 3);
      // Count the frames the driver is pushing but the car barely moves (see `wedged` above).
      this.pinned = intent && moved < Math.hypot(dx, dz) * .2 ? (this.pinned || 0) + 1 : 0;
      this.travel += moved;
    }
    this.elevation = onFoot && campus.elevation ? campus.elevation(this.x, this.z, this.elevation) : 0;
    this.phase += moved * (this.speed < 0 ? -1 : 1);
    const keepOnMove = ['tea', 'coffee', 'snack', 'parcel', 'inspect', 'punch', 'kick', 'slap', 'hit'].includes(this.emote);
    if (onFoot && moved > 0) {
      this.stride += dt * (4.2 + Math.abs(this.speed) * 1.15);
      if (this.emote !== 'none' && !keepOnMove && Math.abs(this.speed) > .20) this.emote = 'none';
      if (keepOnMove) this.emoteBeat += dt;
    } else if (this.emote !== 'none' || onFoot) {
      this.emoteBeat += dt;
    }
    this.sync(onFoot ? steer : this.steer, moved, input.brake || directionChange, onFoot ? 0 : this.yawRate * this.speed);
  }

  // lateral is the sideways acceleration in a turn (m/s²): two-wheelers bank into it and the car rolls with it.
  sync(steer, moved, braking, lateral = 0) {
    this.root.position.set(this.x, this.elevation || 0, this.z);
    this.root.rotation.set(0, -this.yaw, this.roll || 0);
    const asset = this.assets[this.mode];
    const steerAngle = -steer * modes[this.mode].steering / (1 + Math.abs(this.speed) * .08);
    if (asset.wheels) {
      const radius = modes[this.mode].wheel;
      for (const { holder, wheel, front } of asset.wheels) {
        wheel.rotation.x = -this.phase / radius;
        if (front) holder.rotation.y = steerAngle;
      }
    }
    if (asset.bars) asset.bars.rotation.y = steerAngle;
    if (asset.crank) asset.crank.rotation.x = -this.phase * 1.4;
    if (asset.tail && braking !== null) asset.tail.emissiveIntensity = braking ? 1.35 : .36;
    if (this.mode === 'car') asset.body.rotation.z = clamp(lateral * .0024, -.05, .05);
    if (this.mode === 'cycle') {
      const lean = clamp(lateral * .016, -modes.cycle.lean, modes.cycle.lean);
      asset.body.rotation.z = lean;
      asset.rider.spine.rotation.y = steerAngle * .45;
      asset.rider.arms.forEach((arm, i) => {
        arm.rotation.set(1.04 + (i ? 1 : -1) * steerAngle * .22, 0, (i ? 1 : -1) * .06);
        arm.userData.forearm.rotation.x = .24;
      });
      asset.rider.legs.forEach(({ leg, knee }, i) => {
        const cycle = Math.sin(this.phase * 1.4 + i * Math.PI);
        leg.rotation.x = .66 + cycle * .36;
        knee.rotation.x = -.88 - Math.cos(this.phase * 1.4 + i * Math.PI) * .32;
      });
    }
    if (this.mode === 'scooter') {
      const lean = clamp(lateral * .017, -modes.scooter.lean, modes.scooter.lean);
      asset.body.rotation.z = lean;
      asset.rider.spine.rotation.set(-.09, steerAngle * .42, 0);
      asset.rider.arms.forEach((arm, i) => {
        arm.rotation.set(1.10 + (i ? 1 : -1) * steerAngle * .25, 0, (i ? 1 : -1) * .07);
        arm.userData.forearm.rotation.x = .28;
      });
      asset.rider.legs.forEach(({ leg, knee }, i) => {
        leg.rotation.set(1.06, 0, (i ? 1 : -1) * .12);
        knee.rotation.x = -1.10;
      });
    }
    blink(asset.rider || asset.driver);
    if (this.mode === 'walk') {
      const stationaryPose = this.emote === 'propose' || this.emote === 'sit';
      const motion = moved ? Math.abs(this.speed) : 0;
      const pose = this.gesture || (this.emote !== 'none' && !(motion > .35 && stationaryPose) ? this.emote : 'idle');
      const key = pose + (motion > .06 ? (motion > 4.4 ? ':run' : ':walk') : ':still');
      if (key !== this.poseKey) {
        // Cross-fade between poses (start/stop walking, emotes, sitting) instead of snapping.
        if (this.poseKey) this.blendFrom = captureRig(asset);
        this.blendT = 0;
        this.poseKey = key;
      }
      animateStudent(asset, this.stride, motion, pose, this.emoteBeat);
      if (this.blendFrom) {
        this.blendT += Math.min(this.animDt || .016, .05);
        const u = Math.min(1, this.blendT / (key.endsWith(':still') && pose === 'idle' ? .3 : .22));
        blendRig(asset, this.blendFrom, u * u * (3 - 2 * u));
        if (u >= 1) this.blendFrom = null;
      }
    }
  }

  followPose(pose, dt) {
    if (pose.profile) this.setProfile(pose.profile);
    if (pose.mode !== this.mode || pose.color !== this.color) this.setMode(pose.mode, pose.color);
    const nextEmote = pose.emote || 'none';
    if (nextEmote !== this.emote) {
      this.emote = nextEmote;
      this.emoteBeat = 0;
    }
    this.emoteBeat += dt;
    this.animDt = dt;
    const travel = Math.hypot(pose.x - this.x, pose.z - this.z);
    const teleport = travel > 20;
    // Poses arrive already interpolated by the network track, so follow them exactly.
    this.x = pose.x;
    this.z = pose.z;
    this.elevation += ((pose.y || 0) - this.elevation) * (teleport ? 1 : 1 - Math.exp(-dt * 14));
    if (this.gesture || teleport) this.yaw = pose.yaw;
    else this.yaw += turnTo(this.yaw, pose.yaw) * (1 - Math.exp(-dt * 20));
    const velocity = Number.isFinite(pose.vx) ? Math.hypot(pose.vx, pose.vz) : travel / Math.max(dt, .001);
    this.speed = Math.abs(pose.speed || 0) > .05 ? pose.speed : this.mode === 'walk' ? velocity : 0;
    const step = teleport ? 0 : travel;
    this.phase += step * (this.speed < 0 ? -1 : 1);
    const moving = this.mode === 'walk' ? velocity > .15 && Math.abs(this.speed) > .1 : step > .001;
    if (this.mode === 'walk' && moving) this.stride += dt * (4.2 + Math.abs(this.speed) * 1.15);
    this.steer = (this.steer || 0) + ((pose.steer || 0) - (this.steer || 0)) * (1 - Math.exp(-dt * 12));
    if (!this.gesture) this.roll = 0;
    this.sync(this.mode === 'walk' ? 0 : this.steer, moving ? Math.max(step, .01) : 0, null);
  }

  destroy() {
    this.root.removeFromParent();
    for (const asset of Object.values(this.assets)) disposeAsset(asset);
    this.shadow.material.map.dispose();
    this.shadow.material.dispose();
  }

  hideAvatar(hidden) {
    this.assets[this.mode].node.visible = !hidden;
  }
}