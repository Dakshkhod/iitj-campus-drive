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
const rubber = material(0x222725);
const black = material(0x1f2428, .48, .12);
const grey = material(0x727a76, .39, .38);
const glass = new T.MeshStandardMaterial({ color: 0x2f4b57, roughness: .16, metalness: .38, transparent: true, opacity: .58 });
const shadeLens = new T.MeshStandardMaterial({ color: 0x121820, roughness: .12, metalness: .68 });
const eyeWhite = material(0xf4f5f0, .42, .02);
const irisMat = material(0x1b1512, .35, .05);
const soleMat = material(0xedeae0, .72, .02);
const chrome = material(0xd5d8c7, .44, .35);
const whiteLight = new T.MeshStandardMaterial({ color: 0xfff7d5, emissive: 0xffe6af, emissiveIntensity: .32 });
const redLight = new T.MeshStandardMaterial({ color: 0xd73525, emissive: 0xe23624, emissiveIntensity: .56 });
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
const ball = twin(new T.SphereGeometry(1, 22, 16), () => new T.SphereGeometry(1, 9, 7));
const rod = twin(new T.CylinderGeometry(1, 1, 1, 16), () => new T.CylinderGeometry(1, 1, 1, 7));
const taper = twin(new T.CylinderGeometry(1, .80, 1, 18), () => new T.CylinderGeometry(1, .80, 1, 8));
const flare = twin(new T.CylinderGeometry(.82, 1, 1, 18), () => new T.CylinderGeometry(.82, 1, 1, 8));
// A skirt with rings down its length, so its hem can bend with the legs (see skirtWeights).
const skirtShape = twin(new T.CylinderGeometry(.82, 1, 1, 28, 6, true), () => new T.CylinderGeometry(.82, 1, 1, 12, 3, true));
const ring = twin(new T.TorusGeometry(1, .28, 10, 22), () => new T.TorusGeometry(1, .28, 5, 10));
const lathe = (points, depth = 1, segments = 26) => {
  const make = count => {
    const geometry = new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), count);
    geometry.scale(1, 1, depth);
    geometry.computeVertexNormals();
    return geometry;
  };
  return twin(make(segments), () => make(Math.max(6, Math.round(segments / 2.6))));
};
// Limb with a muscle belly: full near the top, easing to a slimmer joint. Spans y -.5..+.5, radius ~1.
const muscle = lathe([[.001, -.5], [.74, -.5], [.80, -.38], [.90, -.15], [.99, .12], [1, .3], [.93, .46], [.6, .5], [.001, .5]]);
// Clothed limbs: cloth hangs straighter than skin. Trouser legs ease out to a hem; sleeves gather at the cuff.
const trouser = lathe([[.001, -.5], [.95, -.5], [.93, -.42], [.88, -.2], [.9, .1], [.98, .38], [1, .5], [.001, .5]]);
const sleeveShape = lathe([[.001, -.5], [.78, -.5], [.86, -.44], [.9, -.2], [.97, .15], [1, .36], [.94, .48], [.001, .5]]);
// Torso shells (spine space, metres). Boy: athletic V-taper. Girl: softer hourglass.
const TORSO = {
  boy: { depth: .58, points: [[.001, .055], [.128, .06], [.131, .12], [.135, .2], [.151, .28], [.170, .34], [.184, .38],
    [.186, .408], [.170, .432], [.120, .452], [.062, .464], [.001, .467]] },
  girl: { depth: .63, points: [[.001, .055], [.132, .06], [.121, .12], [.111, .18], [.117, .24], [.128, .29], [.131, .325],
    [.130, .355], [.142, .385], [.143, .41], [.120, .435], [.080, .452], [.042, .459], [.001, .462]] }
};
const torsoBoy = lathe(TORSO.boy.points, TORSO.boy.depth);
const torsoGirl = lathe(TORSO.girl.points, TORSO.girl.depth);
// A panel that follows the torso's surface: openings, pockets, ribbing, straps, prints and patches.
// phi = PI is the front of the body (-z), 0 the back. The panel spans [y0, y1] up the torso; each edge is an
// angle or a [bottom, top] pair, so an opening can widen towards the collar. lift is its height off the
// surface in metres, applied along the surface normal so it never flickers where the shoulders turn flat.
const patches = new Map();
// Depth of the torso's front surface at height y, for buttons and badges that sit on the chest.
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
  const rows = Math.max(2, Math.ceil((y1 - y0) / .012));
  const span = Math.max(Math.abs(edge(phiB, 0) - edge(phiA, 0)), Math.abs(edge(phiB, 1) - edge(phiA, 1)));
  const cols = Math.max(3, Math.ceil(span * 12));
  const position = [], index = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, y = y0 + (y1 - y0) * t, { r, nr, ny } = shape(y);
    const p0 = edge(phiA, t), p1 = edge(phiB, t);
    for (let j = 0; j <= cols; j++) {
      const phi = p0 + (p1 - p0) * j / cols, sin = Math.sin(phi), cos = Math.cos(phi);
      let nx = nr * sin, nyy = ny, nz = nr * cos / depth;
      const n = Math.hypot(nx, nyy, nz) || 1;
      position.push(r * sin + nx / n * lift, y + nyy / n * lift, r * cos * depth + nz / n * lift);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  sharedGeos.push(geometry);
  patches.set(key, geometry);
  return geometry;
}
const sharedGeos = [box, ball, rod, taper, flare, ring, muscle, trouser, sleeveShape, torsoBoy, torsoGirl];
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
  // Roof, cabin pillars, and interior seats behind tinted glass.
  block(model, trim, 0, 1.77, .42, 1.72, .10, 1.92);
  for (const sign of [-1, 1]) {
    bar(model, trim, [sign * .82, 1.21, -.86], [sign * .79, 1.74, -.46], .055);
    bar(model, trim, [sign * .83, 1.20, .35], [sign * .81, 1.74, .35], .05);
    bar(model, trim, [sign * .82, 1.20, 1.56], [sign * .79, 1.73, 1.33], .065);
    block(model, black, sign * .43, 1.08, .14, .44, .48, .38);
  }
  block(model, black, 0, 1.08, 1.05, 1.44, .46, .38);
  block(model, black, 0, 1.14, -.48, 1.50, .28, .34);
  bodyProfile(model, glass, [[-.85, 1.23], [-.47, 1.73], [1.26, 1.74], [1.62, 1.60], [1.71, 1.23]], 1.76);
  block(model, black, 0, 1.83, .48, 1.64, .09, 1.77);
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
    bar(model, black, [-.42, 1.18, -.32], [-.42, 1.29, -.18], .024);
    const wheelRing = new T.Mesh(ring, black);
    wheelRing.scale.set(.15, .15, .06);
    wheelRing.position.set(-.42, 1.29, -.17);
    wheelRing.rotation.x = .38;
    model.add(wheelRing);

    driver = person('car', driverProfile);
    driver.node.position.set(-.42, .40, .08);
    driver.legs.forEach(({ leg, knee }) => { leg.rotation.x = 1.22; knee.rotation.x = -1.24; });
    driver.arms.forEach(arm => { arm.rotation.x = .92; arm.userData.forearm.rotation.x = .34; });
    model.add(driver.node);
  }
  const wheels = [];
  for (const sign of [-1, 1]) {
    block(model, black, sign * .916, 1.49, .37, .035, .56, .105);
    block(model, black, sign * .904, 1.48, 1.13, .041, .58, .09);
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

// Skin: a touch of warm emissive stands in for light scattering under the skin.
const skinMaterial = color => cachedMaterial('skin:' + color, () => {
  const tone = new T.Color(color);
  return new T.MeshStandardMaterial({
    color: tone, roughness: .52, metalness: 0, emissive: tone.clone().lerp(new T.Color(0xff6040), .35), emissiveIntensity: .07
  });
});
// Fabric: soft sheen at grazing angles so clothes read as cloth rather than plastic.
const fabric = (color, roughness = .86) => cachedMaterial('cloth:' + color + ':' + roughness, () => new T.MeshPhysicalMaterial({
  color, roughness, metalness: 0, sheen: .6, sheenRoughness: .7, sheenColor: new T.Color(color).lerp(new T.Color(0xffffff), .45)
}));
// Hair: near-black is lifted a little so its shape still reads, with a soft sheen along the strands.
const hairMaterial = color => cachedMaterial('hair:' + color, () => {
  const tone = new T.Color(color);
  if (tone.getHSL({}).l < .05) tone.lerp(new T.Color(0x3a2c24), .35);
  return new T.MeshPhysicalMaterial({
    color: tone, roughness: .42, metalness: .02, sheen: .8, sheenRoughness: .35, sheenColor: tone.clone().lerp(new T.Color(0xd8c4b0), .45)
  });
});

function limbSegment(parent, mat, x, y, z, length, radius, geo = muscle) {
  const joint = new T.Group();
  joint.position.set(x, y, z);
  block(joint, mat, 0, 0, 0, radius, radius * .92, radius, ball);
  block(joint, mat, 0, -length / 2, 0, radius, length, radius, geo);
  parent.add(joint);
  return joint;
}

// Where a direction on the unit sphere lands on the sculpted skull, in metres.
function skullPoint(girl, x, y, z) {
  const rx = girl ? .086 : .091, ry = girl ? .113 : .119, rz = girl ? .099 : .104;
  const down = Math.max(0, -y);
  // Jaw narrows toward the chin (more for the girl); the back of the skull tucks into the nape.
  let sx = 1 - (girl ? .34 : .27) * down * down;
  sx *= 1 + .045 * Math.exp(-(((y + .12) / .26) ** 2)) * Math.max(0, -z);
  const sz = z > 0 ? 1 + .06 * Math.max(0, y) - .22 * down : .93;
  let dz = 0;
  // Chin and jawline come slightly forward; the brow sits a touch proud of the eyes.
  if (z < 0 && y < -.55) dz -= (-.55 - y) * (girl ? .10 : .14) * -z;
  if (z < -.5 && y > .05 && y < .32) dz -= .025 * (1 - Math.abs(y - .18) / .14) * Math.max(0, 1 - Math.abs(x) * 1.2);
  return [x * sx * rx, y * ry, (z * sz + dz) * rz];
}

// Sculpted head shape: one smooth surface with a rounded cranium, soft cheekbones, a jaw that tapers to a
// defined chin and a slightly flatter face. Unit-sphere vertices are reshaped, then scaled to metres.
const headShapes = new Map();
function headShape(girl, inflate = 0, line = null, detail = true) {
  const key = girl + ':' + inflate + ':' + (line ? line.join('|') : '') + ':' + detail;
  if (headShapes.has(key)) return headShapes.get(key);
  const geometry = detail ? new T.SphereGeometry(1, 44, 34) : new T.SphereGeometry(1, 20, 15);
  if (detail) twin(geometry, () => headShape(girl, inflate, line, false));
  const p = geometry.attributes.position;
  const unit = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    unit.push([x, y, z]);
    let grow = 1 + inflate;
    if (line) {
      // Below the hairline the shell sinks just under the skin, so the edge follows a smooth curve.
      const t = Math.min(1, Math.max(0, (hairline(line)([x, y, z]) + .03) / .09));
      grow = 1 - .035 + (inflate + .035) * t * t * (3 - 2 * t);
    }
    const [sx, sy, sz] = skullPoint(girl, x, y, z);
    p.setXYZ(i, sx * grow, sy * grow, sz * grow);
  }
  if (line) {
    // Drop triangles that are wholly under the skin.
    const index = geometry.index.array, kept = [], under = unit.map(v => hairline(line)(v) < -.06);
    for (let i = 0; i < index.length; i += 3) {
      if (!(under[index[i]] && under[index[i + 1]] && under[index[i + 2]])) kept.push(index[i], index[i + 1], index[i + 2]);
    }
    geometry.setIndex(kept);
  }
  geometry.computeVertexNormals();
  // The sphere duplicates vertices along its seam; average their normals so the surface stays smooth.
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

// Where the face surface sits (z) at a given point, found once per head shape by casting a ray at it.
const depthCache = new Map();
const browArc = thick => {
  const geometry = new T.TorusGeometry(.031, thick, 6, 14, 1.0);
  geometry.scale(1, 1, .5);
  sharedGeos.push(geometry);
  return geometry;
};
const browArcBoy = browArc(.0029), browArcGirl = browArc(.0018);
function faceDepth(girl, x, y) {
  const key = girl + ':' + x.toFixed(4) + ':' + y.toFixed(4);
  if (depthCache.has(key)) return depthCache.get(key);
  const mesh = new T.Mesh(headShape(girl));
  const hit = new T.Raycaster(new T.Vector3(x, y, -1), new T.Vector3(0, 0, 1)).intersectObject(mesh)[0];
  const z = hit ? hit.point.z : -.09;
  depthCache.set(key, z);
  return z;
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
  const cols = 128, rows = 32, position = [], color = [], index = [];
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
    if (spec.fade) {
      const f = spec.fade(at);
      for (const c of ['r', 'g', 'b']) color.push((hair[c] + (skin[c] - hair[c]) * f) / Math.max(.001, hair[c]));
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
  if (spec.fade) geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  sharedGeos.push(geometry);
  hairCaps.set(key, geometry);
  return geometry;
}

function addFaceAndHair(spine, face, hair, profile, cycling, seated) {
  // Realistic adult head-to-body ratio (~1:7.4) with sculpted brow, cheekbones, eyelids & facial hair
  const headY = .622, headZ = -.012;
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
  const shade = skinMaterial(tone.clone().multiplyScalar(.84).getHex());
  const cheek = skinMaterial(tone.clone().lerp(new T.Color(girl ? 0xc86b68 : 0xb06d58), girl ? .22 : .10).getHex());
  const lip = skinMaterial(tone.clone().lerp(new T.Color(girl ? 0xa94a59 : 0x8f564b), girl ? .46 : .28).getHex());
  const iris = cachedMaterial('iris2', () => material(0x2f1d12, .26, .06));
  const pupil = cachedMaterial('pupil', () => material(0x090706, .18, .12));
  const lash = cachedMaterial('lash', () => material(0x16110f, .6));
  const sparkle = cachedMaterial('sparkle', () => new T.MeshBasicMaterial({ color: 0xffffff }));
  const mouth = cachedMaterial('mouth2', () => material(0x522521, .6));
  const lids = [];

  const eyeX = girl ? .032 : .034, eyeY = .008;
  for (const sign of [-1, 1]) {
    const x = sign * eyeX, z = at(x, eyeY);
    // Natural realistic almond proportions with upper crease fold and subtle cheek plane warmth
    const white = part(eyeWhite, x, eyeY, z + .0042, girl ? .0156 : .0148, girl ? .0084 : .0076, .0054);
    white.rotation.set(0, -sign * .36, sign * -.05);
    part(iris, x, eyeY - .0004, z - .0026, .0068, .0068, .0030);
    part(pupil, x, eyeY - .0004, z - .0048, .0034, .0034, .0018);
    part(sparkle, x + sign * -.0022, eyeY + .0020, z - .0058, .0014, .0014, .001);
    const upper = part(lash, x, eyeY + .0074, z - .0004, girl ? .0160 : .0148, girl ? .0026 : .0020, .0048);
    upper.rotation.z = sign * -.05;
    const crease = part(shade, x, eyeY + .0116, z + .0008, .0140, .0014, .0036);
    crease.rotation.z = sign * -.05;
    if (girl) {
      const flick = part(lash, x + sign * .0145, eyeY + .0086, z + .0018, .0055, .0016, .0036);
      flick.rotation.z = sign * .42;
    }
    part(shade, x, eyeY - .0092, z + .0028, .0115, .0012, .0036);
    part(cheek, sign * .042, -.025, at(.042, -.025, -.001), .015, .010, .004);
    const closed = part(face, x, eyeY, z + .0004, .0162, .0092, .0086);
    closed.visible = false;
    closed.userData.keep = true;
    lids.push(closed);
    const browY = eyeY + (girl ? .021 : .019);
    const brow = part(hair, x + sign * .002, browY - .029, at(x, browY, .0016), 1, 1, 1, girl ? browArcGirl : browArcBoy);
    brow.rotation.set(0, -sign * .32, Math.PI / 2 - .5 + sign * -.08);
    const earX = sign * (girl ? .083 : .088);
    const ear = part(face, earX, -.008, .006, .0095, girl ? .024 : .027, .017);
    ear.rotation.y = sign * .35;
    part(shade, earX + sign * .002, -.008, .002, .0055, .015, .0095);
  }
  const noseZ = at(0, -.021);
  const bridge = part(face, 0, -.008, at(0, -.008, .0038), .0052, .024, .0080);
  bridge.rotation.x = -.32;
  part(face, 0, -.0245, noseZ - .0026, girl ? .0062 : .0070, girl ? .0062 : .0068, .0068);
  for (const sign of [-1, 1]) part(face, sign * (girl ? .0064 : .0074), -.0282, noseZ + .0022, .0038, .0034, .0050);
  part(shade, 0, -.0320, noseZ - .0014, .0058, .0016, .0046);
  const mouthY = girl ? -.053 : -.056, mz = at(0, mouthY);
  part(lip, 0, mouthY + .0038, mz + .0010, girl ? .0136 : .0142, girl ? .0030 : .0024, .0042);
  part(lip, 0, mouthY - .0030, mz + .0008, girl ? .0120 : .0122, girl ? .0042 : .0034, .0048);
  for (const sign of [-1, 1]) {
    const corner = part(mouth, sign * .0118, mouthY + .0014, mz + .0014, .0036, .0009, .0032);
    corner.rotation.z = sign * .32;
  }
  part(mouth, 0, mouthY + .0007, mz + .0004, girl ? .0116 : .0122, .0009, .0038);
  part(shade, 0, mouthY - .011, at(0, mouthY - .011, -.001), .010, .002, .004);

  if (!girl && profile.beard && profile.beard !== 'none') {
    const beardMat = profile.beard === 'stubble'
      ? skinMaterial(tone.clone().lerp(hair.color, .45).getHex())
      : hair;
    if (profile.beard === 'mustache' || profile.beard === 'beard' || profile.beard === 'stubble') {
      const stacheY = mouthY + .0115;
      for (const sign of [-1, 1]) {
        const half = part(beardMat, sign * .0095, stacheY, at(.0095, stacheY, .0015), .0105, .0036, .0045);
        half.rotation.z = -sign * .16;
      }
    }
    if (profile.beard === 'beard' || profile.beard === 'stubble') {
      const chinY = -.086;
      part(beardMat, 0, chinY, at(0, chinY, .003), .030, .022, .016);
      part(beardMat, 0, mouthY - .013, at(0, mouthY - .013, .002), .018, .011, .008);
      for (const sign of [-1, 1]) {
        const jaw = part(beardMat, sign * .044, -.058, at(.044, -.058, .0025), .024, .028, .030);
        jaw.rotation.set(.18, -sign * .35, sign * -.28);
        const sideburn = part(beardMat, sign * .076, -.026, at(.076, -.026, .001), .010, .026, .022);
        sideburn.rotation.y = sign * .2;
      }
    }
  }

  if (profile.eyewear === 'shades' || profile.eyewear === 'glasses') {
    const shadesOn = profile.eyewear === 'shades';
    const lensMat = shadesOn ? shadeLens : glass;
    for (const sign of [-1, 1]) {
      const x = sign * eyeX, z = at(x, eyeY) - .012;
      part(black, x, eyeY + .001, z, .0235, shadesOn ? .0175 : .0165, .0035, rod).rotation.x = Math.PI / 2;
      part(lensMat, x, eyeY + .001, z - .0015, .0205, shadesOn ? .0150 : .0140, .0025, rod).rotation.x = Math.PI / 2;
      bar(head, black, [sign * (eyeX + .022), eyeY + .004, z + .003], [sign * (girl ? .084 : .089), eyeY + .006, .004], .0032);
    }
    part(black, 0, eyeY + .006, at(0, eyeY + .006) - .012, .013, .0028, .0035, box);
  }

  // Hair: a shell over the skull with a real hairline, plus volume for each style.
  const style = profile.hairStyle;
  const long = girl && (style === 'waves' || style === 'braids');
  if (!girl) {
    const cap = part(hair, 0, 0, 0, 1, 1, 1, hairCap(girl, style, hair.color, face.color));
    cap.castShadow = true;
  } else {
    const shell = part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .045, long ? LONG_LINE : SHORT_LINE));
    shell.castShadow = true;
  }
  const top = (x, y, z, sx, sy, sz, rx = 0, rz = 0) => {
    const mesh = part(hair, x, y, z, sx, sy, sz);
    mesh.rotation.set(rx, 0, rz);
    return mesh;
  };
  // Volume on top: a second layer over the crown, following the shape of the skull.
  if (girl) part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .085, CROWN_LINE));
  if (girl) part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .07, SWEEP_LINE));
  if (style === 'waves') {
    for (const sign of [-1, 1]) {
      // Face-framing side sweeps and long locks over the shoulders.
      top(sign * .084, -.070, -.010, .026, .120, .040, 0, sign * .08);
      top(sign * .078, -.190, .004, .030, .060, .044, 0, sign * .15);
    }
    top(0, -.090, .074, .094, .170, .046, -.08);
    top(0, -.230, .086, .082, .060, .040, -.15);
  } else if (style === 'ponytail') {
    top(0, .044, .108, .026, .022, .022);
    const tail = top(0, -.040, .136, .042, .130, .040, .32);
    top(0, -.160, .168, .030, .050, .030, .2);
    tail.userData.tail = true;
    part(fabric(profile.top), 0, .046, .101, .020, .020, .012);
  } else if (style === 'bun') {
    top(0, .116, .066, .050, .046, .048);
    part(fabric(profile.top), 0, .094, .060, .050, .012, .050, rod);
  } else if (style === 'braids') {
    for (const sign of [-1, 1]) {
      for (let b = 0; b < 6; b++) {
        top(sign * (.082 + b * .003), -.030 - b * .042, -.008 - b * .010, .022, .030, .022, 0, sign * .1);
      }
      part(fabric(profile.top), sign * .100, -.290, -.068, .016, .012, .016);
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
  const key = [physical, rough.toFixed(2), metal.toFixed(1), physical && source.sheen > 0, glow].join(':');
  if (!classMaterials.has(key)) {
    const options = { color: 0xffffff, vertexColors: true, roughness: rough, metalness: metal };
    if (glow) Object.assign(options, { emissive: 0xc8664a, emissiveIntensity: .06 });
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

// A hand hanging from the wrist: palm, curled fingers and a thumb on the forward side.
function addHand(forearm, mat, girl, sign) {
  const hand = new T.Group();
  hand.position.set(0, -.232, 0);
  hand.scale.setScalar(1.15);
  block(hand, mat, 0, -.034, 0, girl ? .017 : .020, girl ? .036 : .041, girl ? .030 : .035, ball);
  const fingers = block(hand, mat, 0, -.068, .002, girl ? .015 : .018, girl ? .026 : .030, girl ? .028 : .032, ball);
  fingers.rotation.x = .18;
  const thumb = block(hand, mat, sign * -.004, -.040, -.030, .010, .026, .011, ball);
  thumb.rotation.x = -.45;
  forearm.add(hand);
  return hand;
}

// Trainers: rounded upper, toe cap, contrasting midsole and outsole, and a lace panel.
function addShoe(knee, mat, girl) {
  const z = -.036, y = -.426, k = girl ? .94 : 1.1, h = girl ? 1 : 1.1;
  block(knee, mat, 0, y + .008, z + .022, .058 * k, .050 * h, .094 * k, ball);
  block(knee, mat, 0, y - .002, z - .064 * k, .054 * k, .040 * h, .064 * k, ball);
  block(knee, soleMat, 0, y - .032, z - .014, .063 * k, .022 * h, .140 * k, ball);
  block(knee, cachedMaterial('outsole', () => material(0x3a3633, .9)), 0, y - .044, z - .014, .061 * k, .010, .136 * k, ball);
  block(knee, cachedMaterial('laces', () => material(0xf4f1ea, .7)), 0, y + .034, z - .030, .024 * k, .010, .054 * k, ball);
  // A heel tab and a side stripe make the silhouette read as a trainer from a distance.
  block(knee, soleMat, 0, y + .016, z + .086 * k, .030 * k, .030 * h, .012, ball);
  for (const sign of [-1, 1]) block(knee, soleMat, sign * .052 * k, y - .004, z - .006, .006, .016 * h, .070 * k, ball);
}

// Skirt skinning: the waist stays on the hips, and further down the skirt follows the thighs more and
// more, each side its own leg, so a striding thigh carries the hem forward instead of cutting through
// it. Vertices are in the unit skirt shape: y from .5 (waist) to -.5 (hem), x from -1 (left) to 1.
function skirtWeights(spine, left, right) {
  return (x, y) => {
    // The hips pivot a little below the waistband; from there down the skirt soon moves with the thigh,
    // whose top rises as it swings forward.
    const down = Math.min(1, Math.max(0, (.5 - y - .12) / .42));
    const follow = .96 * down * down * (3 - 2 * down);
    const s = Math.min(1, Math.max(0, (x + .2) / .4));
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
  const top = fabric(profile.top, .84);
  const bottom = fabric(profile.bottom, .9);
  const shoeMat = clothing(profile.shoes, soleMat, .55);
  const face = skinMaterial(profile.skin);
  const hair = hairMaterial(profile.hairColor);
  const innerTee = fabric(0xf4f0e8, .88);
  const trim = fabric(new T.Color(profile.top).multiplyScalar(.62).getHex(), .9);
  const spine = new T.Group();
  spine.position.y = base;
  if (cycling) spine.rotation.x = -.31;
  model.add(spine);

  const shoulderW = girl ? .146 : .184;
  const hipW = girl ? .146 : .134;
  const outfit = profile.outfit;
  const bottomStyle = profile.bottomStyle;
  const skirt = girl && bottomStyle === 'skirt' && !cycling;
  const shorts = bottomStyle === 'shorts' && !cycling;
  const torso = girl ? torsoGirl : torsoBoy;
  const chestFront = girl ? -.086 : -.094;

  // Pelvis, belt and skirt.
  block(spine, bottom, 0, .022, .008, hipW, .128, girl ? .104 : .094, flare);
  let skirtMesh = null;
  if (skirt) {
    skirtMesh = block(spine, bottom, 0, -.06, .008, .172, .25, .136, skirtShape);
    // The open hem would show the inside of the far wall from low angles; a cap under the waist hides it.
    block(spine, bottom, 0, .02, .008, .150, .006, .114, rod);
    block(spine, bottom, 0, .068, .008, .136, .024, .100, rod);
  } else if (outfit === 'jacket' || outfit === 'hoodie') {
    // Tees and kurtas are worn over the waistband, so only the shorter tops show the belt.
    block(spine, black, 0, .074, .008, hipW * .96, .026, girl ? .102 : .094, rod);
    block(spine, chrome, 0, .074, girl ? -.094 : -.088, .030, .020, .010);
  }

  // One smooth torso shell carries every outfit; openings, ribbing, pockets and prints follow its surface.
  const shell = block(spine, top, 0, 0, 0, 1, 1, 1, torso);
  shell.castShadow = true;
  const F = Math.PI;
  const patch = (mat, y0, y1, phi0, phi1, lift) => block(spine, mat, 0, 0, 0, 1, 1, 1, torsoPatch(girl, y0, y1, phi0, phi1, lift));
  const band = (mat, y0, y1, lift) => patch(mat, y0, y1, 0, Math.PI * 2, lift);
  const shade = fabric(new T.Color(profile.top).multiplyScalar(.84).getHex(), .9);
  const neckY = girl ? .449 : .455;
  const neckband = (mat, r, thick = .03) => {
    const collar = new T.Mesh(ring, mat);
    collar.scale.set(r, r * .86, thick);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, neckY, -.006);
    spine.add(collar);
    return collar;
  };
  if (outfit === 'jacket') {
    // Varsity jacket worn open over a white tee: the opening widens towards the collar, edged with
    // knit trim, a striped ribbed hem and collar, and a chenille letter on the chest.
    const open = [F - .20, F - .50], openR = [F + .20, F + .50];
    patch(innerTee, .075, .47, open, openR, .0025);
    patch(trim, .075, .47, [F - .27, F - .58], open, .0045);
    patch(trim, .075, .47, openR, [F + .27, F + .58], .0045);
    band(trim, .060, .112, .009);
    band(innerTee, .080, .089, .010);
    patch(innerTee, .300, .366, F + .62, F + .90, .005);
    patch(trim, .311, .355, F + .67, F + .85, .006);
    neckband(trim, girl ? .056 : .068, .034);
  } else if (outfit === 'hoodie') {
    // Hoodie: hood bunched behind the neck, kangaroo pocket, drawstrings and ribbed hem.
    const hood = block(spine, top, 0, .438, .062, girl ? .108 : .124, .058, .070, ball);
    hood.rotation.x = -.35;
    block(spine, shade, 0, .462, .040, girl ? .072 : .084, .030, .040, ball);
    neckband(top, girl ? .060 : .072, .05);
    patch(shade, .105, .215, F - .62, F + .62, .007);
    patch(top, .205, .222, F - .56, F + .56, .008);
    band(shade, .058, .100, .008);
    for (const sign of [-1, 1]) {
      const cord = block(spine, innerTee, sign * .022, .370, chestFront - .006, .0032, .080, .0032, rod);
      cord.rotation.z = sign * .08;
      block(spine, grey, sign * .025, .328, chestFront - .006, .005, .010, .005, rod);
    }
  } else if (outfit === 'kurti') {
    if (!skirt) block(spine, top, 0, -.075, .008, girl ? .176 : .168, .28, girl ? .132 : .124, flare);
    // Placket with buttons, a mandarin collar and embroidered neckline.
    patch(trim, .30, .445, F - .07, F + .07, .004);
    for (const y of [.33, .37, .41]) block(spine, chrome, 0, y, torsoFront(girl, y) - .005, .0045, .0045, .003, ball);
    block(spine, trim, 0, neckY + .008, -.006, girl ? .054 : .064, .030, girl ? .052 : .060, rod);
    band(trim, .070, .084, .005);
    if (girl) {
      // Contrasting dupatta draped over the left shoulder.
      const scarf = fabric(profile.shoes === 0xf2efe8 ? 0xf3d48c : profile.shoes, .9);
      // It lies over the left shoulder and falls diagonally across the front and down the back.
      const T2 = Math.PI * 2;
      patch(scarf, .085, .462, [F + .06, F + .50], [F + .62, F + 1.06], .008);
      patch(scarf, .07, .462, [T2 - .95, T2 - .55], [T2 - 1.10, T2 - .62], .008);
      patch(trim, .085, .095, F + .06, F + .50, .0085);
    }
  } else {
    // Tee: ribbed crew neck, a chest print and a hem worn just over the waistband.
    neckband(trim, girl ? .056 : .066, .026);
    const light = new T.Color(profile.top).getHSL({}).l > .55;
    const print = fabric(light ? 0x2c3440 : 0xf1ece2, .9);
    patch(print, .285, .345, F - .28, F + .28, .003);
    patch(trim, .303, .327, F - .17, F + .17, .0045);
    band(top, .050, .100, .012);
    band(trim, .050, .056, .0125);
  }

  // Neck: natural athletic taper & IITJ Student ID Lanyard on casual outfits
  block(spine, face, 0, .490, -.010, girl ? .038 : .049, .122, girl ? .041 : .050, flare);
  if (outfit !== 'kurti' && !cycling && !seated) {
    const lanyard = fabric(0x164e63, .65);
    const idCard = clothing(0xfaf8f2, soleMat, .35);
    const idAccent = fabric(0xe8a336, .5);
    for (const sign of [-1, 1]) {
      const strap = block(spine, lanyard, sign * .036, .395, chestFront + .006, .008, .125, .005);
      strap.rotation.z = sign * .26;
    }
    block(spine, idCard, 0, .270, torsoFront(girl, .270) - .007, .034, .048, .005);
    block(spine, idAccent, 0, .288, torsoFront(girl, .288) - .009, .032, .010, .004);
  }

  const lids = addFaceAndHair(spine, face, hair, profile, cycling, seated);

  if (profile.backpack !== false && pose !== 'car') {
    const bag = fabric(profile.backpack, .8);
    const strapMat = fabric(new T.Color(profile.backpack).lerp(new T.Color(0x8a8f96), .35).getHex(), .85);
    block(spine, bag, 0, .262, .118, girl ? .150 : .176, .220, .072, ball);
    block(spine, bag, 0, .200, .168, girl ? .100 : .118, .090, .034, ball);
    block(spine, grey, 0, .320, .150, .110, .012, .010);
    // Straps lie on the body: down the chest, over the shoulder and into the top of the bag.
    for (const sign of [-1, 1]) {
      const front = F + sign * (girl ? .40 : .38), back = sign * .52;
      patch(strapMat, .17, .47, [front - .055, front - .07], [front + .055, front + .07], .010);
      patch(strapMat, .32, .47, back - .07, back + .07, .010);
      block(spine, grey, -sign * (girl ? .052 : .060), .225, chestFront + .004, .014, .012, .008);
    }
  }

  const longSleeve = outfit === 'jacket' || outfit === 'hoodie' || outfit === 'kurti';
  const sleeve = !girl && outfit === 'jacket' ? innerTee : top;
  const legs = [], arms = [];
  for (const sign of [-1, 1]) {
    const legX = sign * (girl ? .074 : .090);
    const thighMat = skirt ? face : bottom;
    const calfMat = skirt || shorts ? face : bottom;
    const thighR = girl ? .072 : bottomStyle === 'cargos' ? .088 : .082;
    const calfR = girl ? .052 : bottomStyle === 'cargos' ? .068 : .062;
    const leg = limbSegment(model, thighMat, legX, base + .02, .01, .44, thighR, skirt ? muscle : taper);
    if (skirt) {
      // Skirt cloth over the hip joint and the top of the thigh, down to the hem: wherever a striding
      // thigh presses out past the skirt it shows the skirt draped over it, never bare skin.
      block(leg, bottom, 0, 0, 0, thighR * 1.1, thighR * 1.02, thighR * 1.1, ball);
      block(leg, bottom, 0, -.1, 0, thighR * 1.07, .2, thighR * 1.07, rod);
    }
    if (shorts) {
      block(leg, bottom, 0, -.13, 0, thighR * 1.1, .26, thighR * 1.1, taper);
      block(leg, shade, 0, -.255, 0, thighR * .92, .012, thighR * .92, rod);
    }
    if (bottomStyle === 'cargos' && !cycling) block(leg, bottom, sign * thighR * .92, -.24, 0, .022, .085, .055, ball);
    const trousers = !skirt && !shorts;
    const knee = limbSegment(leg, calfMat, 0, -.42, 0, .42, trousers ? calfR * 1.02 : calfR, trousers ? trouser : muscle);
    if (bottomStyle === 'palazzo' && !cycling) block(knee, bottom, 0, -.22, 0, calfR * 1.7, .42, calfR * 1.7, flare);
    addShoe(knee, shoeMat, girl);
    legs.push({ leg, knee });
    if (skirtMesh && sign > 0) skirtMesh.userData.weights = skirtWeights(spine, legs[0].leg, leg);

    const armX = sign * shoulderW;
    const armR = girl ? .040 : .052;
    const foreR = girl ? .032 : .041;
    const sleeveMat = longSleeve ? sleeve : face;
    const arm = limbSegment(spine, sleeveMat, armX, .392, 0, .25, longSleeve ? armR * 1.04 : armR, longSleeve ? sleeveShape : muscle);
    const forearm = limbSegment(arm, sleeveMat, 0, -.24, 0, .22, longSleeve ? foreR * 1.06 : foreR, longSleeve ? sleeveShape : muscle);
    if (longSleeve) {
      const cuff = outfit === 'jacket' ? trim : outfit === 'hoodie' ? shade : trim;
      block(forearm, cuff, 0, -.200, 0, foreR * .98, .036, foreR * .98, rod);
      if (outfit === 'jacket') block(forearm, girl ? innerTee : top, 0, -.196, 0, foreR * 1.0, .007, foreR * 1.0, rod);
    } else {
      // Short sleeve over the shoulder and upper half of the arm, with a turned hem.
      block(arm, top, 0, .004, 0, armR * 1.16, armR * 1.08, armR * 1.16, ball);
      block(arm, top, 0, -.060, 0, armR * 1.2, .12, armR * 1.2, flare);
      block(arm, trim, 0, -.118, 0, armR * 1.235, .012, armR * 1.235, rod);
    }
    addHand(forearm, face, girl, sign);
    if (sign < 0) block(forearm, chrome, 0, -.188, 0, foreR * 1.12, .013, foreR * 1.12, rod);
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
  actor.node.position.set(0, moving ? Math.abs(Math.cos(phase)) * (.035 + run * .05) : 0, 0);
  for (const [i, { leg, knee }] of actor.legs.entries()) {
    const swing = moving ? Math.sin(phase + i * Math.PI) * Math.min(.67 + run * .26, motion * .38) : 0;
    leg.rotation.set(swing, 0, 0);
    // Negative X rotation bends a downward shin backward at the knee; a runner tucks the trailing heel.
    const tuck = run * Math.max(0, -Math.sin(phase + i * Math.PI + .7)) * 1.05;
    knee.rotation.set(moving ? -Math.max(.04, -swing * .65) - tuck - run * .12 : -.035, 0, 0);
    const arm = actor.arms[i];
    arm.rotation.set(-swing * (.62 + run * .3), 0, (i ? 1 : -1) * (moving ? .12 + run * .05 : .10));
    // Positive X rotation bends a downward forearm forward at the elbow.
    arm.userData.forearm.rotation.x = moving ? .24 + run * 1.05 : .14;
  }
  const hand = actor.arms[side > 0 ? 0 : 1];
  if (actor.props) {
    for (const [kind, mesh] of Object.entries(actor.props)) mesh.visible = kind === gesture;
  }
  if (gesture === 'chat') {
    hand.rotation.x = .38 + Math.max(0, Math.sin(beat * 3.1)) * .34;
    hand.userData.forearm.rotation.x = .82;
  }
  if (gesture === 'tea' || gesture === 'coffee') {
    const sip = gesture === 'coffee' ? Math.pow(Math.max(0, Math.sin(beat * 1.65)), 3) * .50
      : Math.pow(Math.max(0, Math.sin(beat * 1.9)), 3) * .55;
    hand.rotation.x = .35 + sip;
    hand.userData.forearm.rotation.x = 1.08;
  }
  if (gesture === 'snack') {
    hand.rotation.x = .32 + Math.pow(Math.max(0, Math.sin(beat * 1.75)), 4) * .42;
    hand.userData.forearm.rotation.x = .94;
  }
  if (gesture === 'wave') {
    const waveArm = actor.arms[1];
    waveArm.rotation.set(.35, 0, 2.35 + Math.sin(beat * 7.2) * .35);
    waveArm.userData.forearm.rotation.x = .32;
  }
  if (gesture === 'highfive') {
    const hiArm = actor.arms[1];
    hiArm.rotation.set(1.52 + Math.sin(beat * 6) * .18, 0, .18);
    hiArm.userData.forearm.rotation.x = 1.05;
    actor.spine.rotation.x = -.07;
  }
  if (gesture === 'dance') {
    const bounce = Math.abs(Math.sin(beat * 5.2));
    actor.node.position.y = bounce * .07;
    actor.spine.rotation.set(Math.sin(beat * 5.2) * .08, Math.sin(beat * 2.6) * .25, Math.cos(beat * 5.2) * .10);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      const step = Math.sin(beat * 5.2 + i * Math.PI) * .24;
      leg.rotation.set(step, 0, (i ? 1 : -1) * .06);
      knee.rotation.x = -.24 - Math.max(0, step);
      actor.arms[i].rotation.set(.85 + Math.cos(beat * 5.2 + i * Math.PI) * .48, 0, (i ? 1 : -1) * .36);
      actor.arms[i].userData.forearm.rotation.x = 1.02;
    }
  }
  if (gesture === 'cheer') {
    actor.node.position.y = Math.abs(Math.sin(beat * 6.5)) * .12;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.35, 0, (i ? 1 : -1) * (2.55 + Math.sin(beat * 9) * .24));
      arm.userData.forearm.rotation.x = .28;
    }
  }
  if (gesture === 'namaste') {
    // Palms pressed together just in front of the sternum, fingers up, elbows relaxed at the sides;
    // a slow, gentle bow of the head and shoulders, then hold. The upper-arm twist (y) turns each
    // forearm inward so the hands meet on the centre line instead of sinking into the chest.
    const bow = Math.sin(Math.min(1, beat / 1.6) * Math.PI);
    actor.spine.rotation.x = -.02 - bow * .16;
    actor.spine.rotation.z = 0;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.2, (i ? 1 : -1) * .68, (i ? -1 : 1) * .09);
      arm.userData.forearm.rotation.x = 2.08;
    }
  }
  if (gesture === 'clap') {
    const open = .5 + .5 * Math.sin(beat * 12.5);
    actor.node.position.y = Math.abs(Math.sin(beat * 6.25)) * .025;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(1.0, 0, (i ? -1 : 1) * (.62 - open * .26));
      arm.userData.forearm.rotation.x = .7;
    }
  }
  if (gesture === 'fistbump') {
    const punch = Math.pow(Math.max(0, Math.sin(Math.min(beat, 1.2) * Math.PI / 1.2)), .7);
    const bumpArm = actor.arms[1];
    actor.spine.rotation.x = -.05 - punch * .06;
    bumpArm.rotation.set(.9 + punch * .55, 0, -.06);
    bumpArm.userData.forearm.rotation.x = .9 - punch * .72;
  }
  if (gesture === 'selfie') {
    const phoneArm = actor.arms[0];
    const peace = actor.arms[1];
    actor.spine.rotation.z = .07;
    actor.spine.rotation.y = .1;
    actor.node.position.y = Math.abs(Math.sin(beat * 2.2)) * .015;
    phoneArm.rotation.set(2.05, 0, -.42);
    phoneArm.userData.forearm.rotation.x = .38;
    peace.rotation.set(.34, 0, .58 + Math.sin(beat * 3) * .03);
    peace.userData.forearm.rotation.x = 2.05;
  }
  if (gesture === 'laugh') {
    const shake = Math.sin(beat * 17) * .5 + .5;
    actor.spine.rotation.x = .09 + shake * .05;
    actor.spine.position.y += shake * .012;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.42, 0, (i ? -1 : 1) * .2);
      arm.userData.forearm.rotation.x = 1.32;
    }
  }
  if (gesture === 'pair') hand.rotation.z = side * .19;
  if (gesture === 'hug') {
    actor.spine.rotation.x = -.11;
    actor.spine.rotation.z = side * .05;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(1.24, 0, (i ? -1 : 1) * .30);
      arm.userData.forearm.rotation.x = .98;
    }
  }
  if (gesture === 'kiss') {
    const lean = Math.min(1, beat * 1.4);
    actor.spine.rotation.set(-.18 * lean, .05 * side, .12 * lean * side);
    actor.arms[0].rotation.set(1.12, 0, -.26);
    actor.arms[0].userData.forearm.rotation.x = 1.05;
    actor.arms[1].rotation.set(.95, 0, .28);
    actor.arms[1].userData.forearm.rotation.x = 1.15;
  }
  if (gesture === 'propose') {
    actor.spine.position.y -= .32;
    actor.spine.rotation.x = -.08;
    actor.legs[0].leg.position.y = actor.base - .30;
    actor.legs[0].leg.rotation.x = 1.38;
    actor.legs[0].knee.rotation.x = -1.45;
    actor.legs[1].leg.position.y = actor.base - .30;
    actor.legs[1].leg.rotation.x = -.18;
    actor.legs[1].knee.rotation.x = -1.45;
    actor.arms[1].rotation.set(1.25, 0, -.08);
    actor.arms[1].userData.forearm.rotation.x = .32;
    actor.arms[0].rotation.set(.25, 0, -.12);
    actor.arms[0].userData.forearm.rotation.x = .45;
    return;
  }
  if (gesture === 'punch') {
    const snap = Math.sin(Math.min(1, beat * 4.2) * Math.PI);
    actor.spine.rotation.set(-.14 * snap, .42 * snap, -.06 * snap);
    actor.arms[0].rotation.set(1.25, 0, -.18);
    actor.arms[0].userData.forearm.rotation.x = 1.55;
    actor.arms[1].rotation.set(1.55 + .22 * snap, 0, .06);
    actor.arms[1].userData.forearm.rotation.x = 1.15 - 1.05 * snap;
    actor.legs[0].leg.rotation.x = .32;
    actor.legs[1].leg.rotation.x = -.32;
  }
  if (gesture === 'kick') {
    const snap = Math.sin(Math.min(1, beat * 3.5) * Math.PI);
    actor.spine.rotation.set(.18 * snap, -.26 * snap, -.14 * snap);
    actor.legs[1].leg.rotation.set(1.55 * snap, 0, .12 * snap);
    actor.legs[1].knee.rotation.x = -.18 * (1 - snap);
    actor.legs[0].leg.rotation.x = -.12 * snap;
    actor.arms[0].rotation.set(1.15, 0, -.25);
    actor.arms[0].userData.forearm.rotation.x = 1.35;
    actor.arms[1].rotation.set(.95, 0, .35);
    actor.arms[1].userData.forearm.rotation.x = .95;
  }
  if (gesture === 'hit') {
    const recoil = Math.sin(Math.min(1, beat * 3.2) * Math.PI);
    actor.spine.rotation.set(.28 * recoil, -.15 * recoil, .10 * recoil);
    actor.node.position.y = -.04 * recoil;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(.85 * recoil, 0, (i ? 1 : -1) * .45);
      arm.userData.forearm.rotation.x = 1.3;
    }
  }
  if (gesture === 'ko') {
    actor.node.position.y = .14;
    actor.spine.position.y = actor.base - .72;
    actor.spine.rotation.set(1.38, 0, .18);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      leg.position.y = actor.base - .70;
      leg.rotation.set(1.42, 0, (i ? 1 : -1) * .18);
      knee.rotation.x = -.22;
      actor.arms[i].rotation.set(1.1, 0, (i ? 1 : -1) * .68);
      actor.arms[i].userData.forearm.rotation.x = .32;
    }
    return;
  }
  if (gesture === 'carry-host') {
    actor.arms[0].rotation.set(1.42, 0, -.32);
    actor.arms[0].userData.forearm.rotation.x = 1.38;
  }
  if (gesture === 'carry-back') {
    actor.spine.rotation.x = -.16;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(-.45, 0, (i ? 1 : -1) * .18);
      arm.userData.forearm.rotation.x = 1.05;
    }
  }
  if (gesture === 'carried-shoulder') {
    actor.node.position.set(0, 1.34, 0);
    actor.spine.position.y = actor.base;
    actor.spine.rotation.set(1.48, 0, 0);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      leg.position.y = actor.base;
      leg.rotation.set(.35, 0, (i ? 1 : -1) * .08);
      knee.rotation.x = -1.15;
      actor.arms[i].rotation.set(-.35, 0, (i ? 1 : -1) * .15);
      actor.arms[i].userData.forearm.rotation.x = .25;
    }
    return;
  }
  if (gesture === 'piggyback') {
    actor.node.position.set(0, .52, 0);
    actor.spine.position.y = actor.base;
    actor.spine.rotation.set(-.22, 0, 0);
    for (const [i, { leg, knee }] of actor.legs.entries()) {
      const sideSign = i ? 1 : -1;
      leg.position.y = actor.base;
      leg.rotation.set(1.15, 0, sideSign * .48);
      knee.rotation.x = -1.45;
      actor.arms[i].rotation.set(1.18, 0, -sideSign * .22);
      actor.arms[i].userData.forearm.rotation.x = 1.15;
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
    }
    for (const { leg, knee } of actor.legs) {
      leg.position.y = actor.base - (gesture === 'car-seat' ? .24 : .39);
      leg.rotation.x = 1.24;
      knee.rotation.x = -1.26;
    }
  } else {
    for (const { leg } of actor.legs) leg.position.y = actor.base + .01;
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
    const holdingDrink = ['tea', 'coffee', 'snack'].includes(this.emote);
    if (onFoot && moved > 0) {
      this.stride += dt * (4.2 + Math.abs(this.speed) * 1.15);
      if (this.emote !== 'none' && !holdingDrink && Math.abs(this.speed) > .35) this.emote = 'none';
      if (holdingDrink) this.emoteBeat += dt;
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
    if (asset.tail && braking !== null) asset.tail.emissiveIntensity = braking ? 2.4 : .56;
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
      const pose = this.gesture || (this.emote !== 'none' ? this.emote : 'idle');
      const motion = moved ? Math.abs(this.speed) : 0;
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