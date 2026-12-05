import { clamp, turnTo } from './geo.js';

const T = globalThis.THREE;
export const modes = {
  walk: { speed: 3.4, boost: 6.4, reverse: 2.2, accel: 13, brake: 16, drag: 12, radius: .32, name: 'On foot' },
  cycle: { speed: 11.4, boost: 14.8, reverse: 2.2, accel: 7.6, brake: 11.5, drag: 1.5, radius: .38, base: 1.24, steering: .57, grip: 8, wheel: .347, name: 'Cycle' },
  scooter: { speed: 19.2, boost: 22.5, reverse: 2.5, accel: 9.8, brake: 14.0, drag: 1.7, radius: .42, base: 1.28, steering: .56, grip: 7.5, wheel: .265, name: 'Scooter' },
  car: { speed: 23.6, boost: 27.2, reverse: 5.2, accel: 11.6, brake: 16.0, drag: 1.85, radius: 1.0, base: 2.49, steering: .65, grip: 5.6, wheel: .415, name: 'Car' }
};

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
const box = new T.BoxGeometry(1, 1, 1);
const ball = new T.SphereGeometry(1, 22, 16);
const rod = new T.CylinderGeometry(1, 1, 1, 16);
const taper = new T.CylinderGeometry(1, .80, 1, 18);
const flare = new T.CylinderGeometry(.82, 1, 1, 18);
const ring = new T.TorusGeometry(1, .28, 10, 22);
const lathe = (points, depth = 1, segments = 26) => {
  const geometry = new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), segments);
  geometry.scale(1, 1, depth);
  geometry.computeVertexNormals();
  return geometry;
};
// Limb with a muscle belly: full near the top, easing to a slimmer joint. Spans y -.5..+.5, radius ~1.
const muscle = lathe([[.001, -.5], [.74, -.5], [.80, -.38], [.90, -.15], [.99, .12], [1, .3], [.93, .46], [.6, .5], [.001, .5]]);
// Torso shells (spine space, metres). Boy: athletic V-taper. Girl: softer hourglass.
const TORSO = {
  boy: { depth: .58, points: [[.001, .055], [.128, .06], [.131, .12], [.135, .2], [.151, .28], [.170, .34], [.184, .38],
    [.186, .408], [.170, .432], [.120, .452], [.062, .464], [.001, .467]] },
  girl: { depth: .63, points: [[.001, .055], [.132, .06], [.121, .12], [.111, .18], [.117, .24], [.128, .29], [.131, .325],
    [.130, .355], [.142, .385], [.143, .41], [.120, .435], [.080, .452], [.042, .459], [.001, .462]] }
};
const torsoBoy = lathe(TORSO.boy.points, TORSO.boy.depth);
const torsoGirl = lathe(TORSO.girl.points, TORSO.girl.depth);
// A panel that follows the torso's surface: openings, pockets, ribbing, prints and patches.
// phi = PI is the front of the body; the patch spans [phi0, phi1] around and [y0, y1] up the torso.
const patches = new Map();
function torsoPatch(girl, y0, y1, phi0, phi1, grow = 1.012) {
  const key = [girl, y0, y1, phi0, phi1, grow].join(':');
  if (patches.has(key)) return patches.get(key);
  const { points, depth } = TORSO[girl ? 'girl' : 'boy'];
  const radius = y => {
    for (let i = 1; i < points.length; i++) {
      const [r0, a] = points[i - 1], [r1, b] = points[i];
      if (y <= b) return r0 + (r1 - r0) * (y - a) / (b - a || 1);
    }
    return points.at(-1)[0];
  };
  const steps = Math.max(2, Math.ceil((y1 - y0) / .02));
  const profile = [];
  for (let i = 0; i <= steps; i++) {
    const y = y0 + (y1 - y0) * i / steps;
    profile.push(new T.Vector2(Math.max(.002, radius(y) * grow), y));
  }
  const geometry = new T.LatheGeometry(profile, Math.max(3, Math.ceil((phi1 - phi0) * 10)), phi0, phi1 - phi0);
  geometry.scale(1, 1, depth);
  geometry.computeVertexNormals();
  sharedGeos.push(geometry);
  patches.set(key, geometry);
  return geometry;
}
const sharedGeos = [box, ball, rod, taper, flare, ring, muscle, torsoBoy, torsoGirl];
const axle = new T.Vector3(0, 1, 0);

export const characterOptions = {
  boyHair: ['fade', 'quiff', 'parted', 'curly'],
  girlHair: ['waves', 'ponytail', 'braids', 'bun'],
  outfits: ['jacket', 'hoodie', 'tee', 'kurti'],
  boyBottoms: ['jeans', 'cargos', 'shorts'],
  girlBottoms: ['skirt', 'jeans', 'palazzo'],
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

// Sculpted head shape: one smooth surface with a rounded cranium, soft cheekbones, a jaw that tapers to a
// defined chin and a slightly flatter face. Unit-sphere vertices are reshaped, then scaled to metres.
const headShapes = new Map();
function headShape(girl, inflate = 0, line = null) {
  const key = girl + ':' + inflate + ':' + (line ? line.join('|') : '');
  if (headShapes.has(key)) return headShapes.get(key);
  const rx = girl ? .086 : .091, ry = girl ? .113 : .119, rz = girl ? .099 : .104;
  const geometry = new T.SphereGeometry(1, 44, 34);
  const p = geometry.attributes.position;
  const unit = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    unit.push([x, y, z]);
    const down = Math.max(0, -y);
    // Jaw narrows toward the chin (more for the girl); the back of the skull tucks into the nape.
    let sx = 1 - (girl ? .34 : .27) * down * down;
    sx *= 1 + .045 * Math.exp(-(((y + .12) / .26) ** 2)) * Math.max(0, -z);
    const sz = z > 0 ? 1 + .06 * Math.max(0, y) - .22 * down : .93;
    let dz = 0;
    // Chin and jawline come slightly forward; the brow sits a touch proud of the eyes.
    if (z < 0 && y < -.55) dz -= (-.55 - y) * (girl ? .10 : .14) * -z;
    if (z < -.5 && y > .05 && y < .32) dz -= .025 * (1 - Math.abs(y - .18) / .14) * Math.max(0, 1 - Math.abs(x) * 1.2);
    let grow = 1 + inflate;
    if (line) {
      // Below the hairline the shell sinks just under the skin, so the edge follows a smooth curve.
      const t = Math.min(1, Math.max(0, (hairline(line)([x, y, z]) + .03) / .09));
      grow = 1 - .035 + (inflate + .035) * t * t * (3 - 2 * t);
    }
    p.setXYZ(i, x * sx * rx * grow, y * ry * grow, (z * sz + dz) * rz * grow);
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
const FRONT_LINE = [[0, .52], [.5, .56], [.9, .70], [1.2, 1.2], [Math.PI, 1.2]];
const LONG_LINE = [[0, .50], [.45, .42], [.9, .24], [1.3, -.25], [2.0, -.62], [Math.PI, -.70]];

const hairShell = (girl, inflate, points) => headShape(girl, inflate, points);

function addFaceAndHair(spine, face, hair, profile, cycling, seated) {
  const headY = .632, headZ = -.010;
  const girl = profile.gender === 'girl';
  const head = new T.Group();
  head.position.set(0, headY, headZ);
  spine.add(head);
  const skull = block(head, face, 0, 0, 0, 1, 1, 1, headShape(girl));
  skull.name = 'head';
  skull.castShadow = true;
  const part = (mat, x, y, z, sx, sy, sz, geo = ball) => block(head, mat, x, y, z, sx, sy, sz, geo);
  const at = (x, y, out = 0) => faceDepth(girl, Math.abs(x), y) - out;

  const tone = new T.Color(face.color.getHex());
  const shade = skinMaterial(tone.clone().multiplyScalar(.86).getHex());
  const lip = skinMaterial(tone.clone().lerp(new T.Color(girl ? 0xb04a5a : 0x9a5a4c), girl ? .5 : .32).getHex());
  const iris = cachedMaterial('iris2', () => material(0x3d2617, .28, .05));
  const pupil = cachedMaterial('pupil', () => material(0x0b0908, .2, .1));
  const lash = cachedMaterial('lash', () => material(0x16110f, .6));
  const sparkle = cachedMaterial('sparkle', () => new T.MeshBasicMaterial({ color: 0xffffff }));
  const mouth = cachedMaterial('mouth2', () => material(0x5a2a26, .6));
  const lids = [];

  const eyeX = girl ? .033 : .035, eyeY = .006;
  for (const sign of [-1, 1]) {
    const x = sign * eyeX, z = at(x, eyeY);
    // Almond eye set into the face: sclera, a large iris, pupil and a catch-light.
    const white = part(eyeWhite, x, eyeY, z + .0042, girl ? .0182 : .0172, girl ? .0122 : .0112, .0062);
    white.rotation.set(0, -sign * .38, sign * -.06);
    part(iris, x, eyeY - .0005, z - .0035, .0088, .0088, .0035);
    part(pupil, x, eyeY - .0005, z - .0062, .0044, .0044, .002);
    part(sparkle, x + sign * -.0028, eyeY + .003, z - .0074, .0018, .0018, .001);
    // Upper lash line frames the eye; the girl's flicks out at the corner.
    const upper = part(lash, x, eyeY + .0102, z - .0002, girl ? .0185 : .0172, girl ? .0030 : .0022, .0052);
    upper.rotation.z = sign * -.06;
    if (girl) {
      const flick = part(lash, x + sign * .017, eyeY + .0118, z + .002, .0065, .0020, .004);
      flick.rotation.z = sign * .45;
    }
    part(shade, x, eyeY - .0118, z + .0028, .013, .0014, .004);
    // Blink lid (hidden until it blinks).
    const closed = part(face, x, eyeY, z + .0005, .0185, .0118, .0102);
    closed.visible = false;
    closed.userData.keep = true;
    lids.push(closed);
    // Brow: one soft arc, thicker for the boy, following the curve of the brow ridge.
    const browY = eyeY + (girl ? .024 : .022);
    const brow = part(hair, x + sign * .002, browY - .030, at(x, browY, .0015), 1, 1, 1, girl ? browArcGirl : browArcBoy);
    brow.rotation.set(0, -sign * .32, Math.PI / 2 - .5 + sign * -.08);
    // Ears, level between brow and nose, with an inner bowl.
    const earX = sign * (girl ? .084 : .089);
    const ear = part(face, earX, -.010, .006, .010, girl ? .025 : .028, .018);
    ear.rotation.y = sign * .35;
    part(shade, earX + sign * .002, -.010, .002, .006, .016, .010);
  }
  // Nose: slim bridge, rounded tip and soft nostril wings.
  const noseZ = at(0, -.022);
  const bridge = part(face, 0, -.010, at(0, -.010, .0035), .0058, .025, .0085);
  bridge.rotation.x = -.34;
  part(face, 0, -.0255, noseZ - .0025, girl ? .0068 : .0078, girl ? .0068 : .0076, .0072);
  for (const sign of [-1, 1]) part(face, sign * (girl ? .0070 : .0080), -.0295, noseZ + .0022, .0042, .0038, .0055);
  part(shade, 0, -.0335, noseZ - .0015, .0065, .0018, .005);
  // Lips with a faint smile.
  const mouthY = girl ? -.054 : -.057, mz = at(0, mouthY);
  part(lip, 0, mouthY + .0042, mz + .0012, girl ? .0145 : .0150, girl ? .0036 : .0028, .0045);
  part(lip, 0, mouthY - .0034, mz + .0010, girl ? .0128 : .0128, girl ? .0048 : .0038, .0052);
  for (const sign of [-1, 1]) {
    const corner = part(mouth, sign * .0126, mouthY + .0015, mz + .0016, .0040, .0010, .0035);
    corner.rotation.z = sign * .35;
  }
  part(mouth, 0, mouthY + .0008, mz + .0004, girl ? .0125 : .0130, .0010, .004);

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
  const shell = part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, style === 'fade' ? .03 : .045, long ? LONG_LINE : SHORT_LINE));
  shell.castShadow = true;
  const top = (x, y, z, sx, sy, sz, rx = 0, rz = 0) => {
    const mesh = part(hair, x, y, z, sx, sy, sz);
    mesh.rotation.set(rx, 0, rz);
    return mesh;
  };
  // Volume on top: a second layer over the crown, following the shape of the skull.
  if (style !== 'fade') part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, style === 'curly' ? .1 : .085, CROWN_LINE));
  if (style === 'fade') {
    part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .06, CROWN_LINE));
  } else if (style === 'quiff') {
    // Front swept up and back.
    part(hair, 0, .006, -.004, 1, 1, 1, hairShell(girl, .15, FRONT_LINE));
  } else if (style === 'parted') {
    // Side part with the fringe swept across.
    part(hair, 0, 0, 0, 1, 1, 1, hairShell(girl, .11, FRONT_LINE));
    const fringe = top(-.022, .072, -.084, .052, .016, .022, .25, .38);
    fringe.scale.z = .016;
  } else if (style === 'curly') {
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399, r = Math.sqrt(i / 26);
      const x = Math.cos(a) * r * .080, z = Math.sin(a) * r * .088 - .006;
      const y = .112 - r * r * .060;
      top(x, y, z, .026, .024, .026);
    }
    for (const sign of [-1, 1]) top(sign * .060, .060, -.060, .024, .024, .024);
  } else if (style === 'waves') {
    for (const sign of [-1, 1]) {
      // Face-framing side sweeps and long locks over the shoulders.
      top(sign * .054, .070, -.070, .046, .034, .036, .2, sign * .5);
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
    for (const sign of [-1, 1]) top(sign * .060, .060, -.072, .036, .030, .030, .2, sign * .5);
  } else if (style === 'bun') {
    top(0, .116, .066, .050, .046, .048);
    part(fabric(profile.top), 0, .094, .060, .050, .012, .050, rod);
    for (const sign of [-1, 1]) top(sign * .058, .062, -.070, .034, .030, .030, .2, sign * .5);
  } else if (style === 'braids') {
    for (const sign of [-1, 1]) {
      top(sign * .054, .070, -.070, .044, .032, .034, .2, sign * .5);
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

// Characters are built from many small parts. Merging each joint's parts by material family into
// vertex-coloured meshes keeps a crowd of students to a few hundred draw calls.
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

function compact(root) {
  const holders = [];
  root.traverse(node => { if (!node.isMesh) holders.push(node); });
  for (const holder of holders) {
    const buckets = new Map();
    for (const child of [...holder.children]) {
      if (!child.isMesh || child.userData.keep) continue;
      const shared = classMaterial(child.material);
      const target = shared || child.material;
      if (!buckets.has(target)) buckets.set(target, []);
      buckets.get(target).push(child);
    }
    for (const [target, meshes] of buckets) {
      if (meshes.length < 2 && !target.vertexColors) continue;
      const position = [], normal = [], color = [];
      let shadow = false;
      for (const mesh of meshes) {
        mesh.updateMatrix();
        const geometry = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrix);
        position.push(...geometry.attributes.position.array);
        normal.push(...geometry.attributes.normal.array);
        const tint = mesh.material.color;
        for (let i = 0; i < geometry.attributes.position.count; i++) color.push(tint.r, tint.g, tint.b);
        geometry.dispose();
        shadow ||= mesh.castShadow;
        holder.remove(mesh);
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
      geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
      if (target.vertexColors) geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
      geometry.computeBoundingSphere();
      const merged = new T.Mesh(geometry, target);
      merged.castShadow = shadow;
      merged.receiveShadow = true;
      holder.add(merged);
    }
  }
  return root;
}

// A hand hanging from the wrist: palm, curled fingers and a thumb on the forward side.
function addHand(forearm, mat, girl, sign) {
  const hand = new T.Group();
  hand.position.set(0, -.232, 0);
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
  const z = -.034, y = -.428, scale = girl ? .88 : 1;
  block(knee, mat, 0, y + .006, z + .022, .056 * scale, .046, .090 * scale, ball);
  block(knee, mat, 0, y - .004, z - .060 * scale, .052 * scale, .036, .060 * scale, ball);
  block(knee, soleMat, 0, y - .032, z - .012, .060 * scale, .020, .134 * scale, ball);
  block(knee, cachedMaterial('outsole', () => material(0x3a3633, .9)), 0, y - .043, z - .012, .058 * scale, .010, .130 * scale, ball);
  block(knee, cachedMaterial('laces', () => material(0xf4f1ea, .7)), 0, y + .030, z - .028, .022 * scale, .010, .050 * scale, ball);
}

function person(pose = 'walk', rawProfile = {}) {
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

  const shoulderW = girl ? .150 : .192;
  const hipW = girl ? .146 : .134;
  const outfit = profile.outfit;
  const bottomStyle = profile.bottomStyle;
  const skirt = girl && bottomStyle === 'skirt' && !cycling;
  const shorts = bottomStyle === 'shorts' && !cycling;
  const torso = girl ? torsoGirl : torsoBoy;
  const chestFront = girl ? -.086 : -.094;

  // Pelvis, belt and skirt.
  block(spine, bottom, 0, .022, .008, hipW, .128, girl ? .104 : .094, flare);
  if (skirt) {
    block(spine, bottom, 0, -.06, .008, .172, .25, .136, flare);
    block(spine, bottom, 0, .068, .008, .136, .024, .100, rod);
  } else {
    block(spine, black, 0, .074, .008, hipW * .96, .026, girl ? .102 : .094, rod);
    block(spine, chrome, 0, .074, girl ? -.094 : -.088, .030, .020, .010);
  }

  // One smooth torso shell carries every outfit; details are layered on its surface.
  const shell = block(spine, top, 0, 0, 0, 1, 1, 1, torso);
  shell.castShadow = true;
  const collar = new T.Mesh(ring, outfit === 'tee' ? trim : top);
  collar.scale.set(girl ? .050 : .062, girl ? .045 : .055, .03);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, .452, -.006);
  spine.add(collar);
  if (outfit === 'jacket') {
    // Jacket worn open over a white top: front panel, turned-back lapels, piped edges and a ribbed hem.
    const depth = girl ? .63 : .58;
    const panelW = girl ? .072 : .082;
    for (const [y, r] of [[.13, girl ? .121 : .131], [.22, girl ? .114 : .137], [.31, girl ? .131 : .160], [.39, girl ? .142 : .185]]) {
      block(spine, innerTee, 0, y, -r * depth - .002, panelW, .092, .010);
    }
    for (const sign of [-1, 1]) {
      const lapel = block(spine, top, sign * (panelW / 2 + .010), .36, chestFront - .006, .024, .11, .012);
      lapel.rotation.z = sign * .32;
      block(spine, trim, sign * (panelW / 2 + .002), .25, chestFront + .002, .006, .32, .008);
    }
    block(spine, innerTee, 0, .066, .006, (girl ? .134 : .130), .020, girl ? .086 : .078, rod);
  } else if (outfit === 'hoodie') {
    block(spine, top, 0, .43, .074, girl ? .098 : .114, .060, .062, ball);
    block(spine, trim, 0, .150, chestFront + .016, girl ? .086 : .104, .066, .018, ball);
    for (const sign of [-1, 1]) block(spine, innerTee, sign * .026, .36, chestFront - .002, .0045, .085, .0045);
  } else if (outfit === 'kurti') {
    if (!skirt) block(spine, top, 0, -.07, .008, girl ? .160 : .156, .27, girl ? .120 : .110, flare);
    block(spine, trim, 0, .350, chestFront + .004, .012, .12, .010);
    if (girl) {
      // Contrasting dupatta draped over the left shoulder.
      const scarf = fabric(profile.shoes === 0xf2efe8 ? 0xf3d48c : profile.shoes, .9);
      const drape = block(spine, scarf, -.072, .25, -.012, .050, .36, .110, ball);
      drape.rotation.z = -.22;
    }
  } else {
    block(spine, trim, 0, .075, .004, girl ? .124 : .132, .016, girl ? .092 : .080, rod);
  }

  block(spine, face, 0, .484, -.010, girl ? .036 : .046, .120, girl ? .040 : .048, taper);
  const lids = addFaceAndHair(spine, face, hair, profile, cycling, seated);

  if (profile.backpack !== false && pose !== 'car') {
    const bag = fabric(profile.backpack, .8);
    block(spine, bag, 0, .262, .118, girl ? .150 : .176, .220, .072, ball);
    block(spine, bag, 0, .200, .168, girl ? .100 : .118, .090, .034, ball);
    block(spine, grey, 0, .320, .150, .110, .012, .010);
    for (const x of [-.074, .074]) {
      const strap = block(spine, bag, x, .300, -.004, .018, .170, .180, ball);
      strap.scale.z = .19;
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
    const leg = limbSegment(model, thighMat, legX, base + .02, .01, .44, thighR);
    if (skirt) block(leg, bottom, 0, -.07, 0, thighR * 1.08, .14, thighR * 1.08, taper);
    if (shorts) block(leg, bottom, 0, -.13, 0, thighR * 1.1, .26, thighR * 1.1, taper);
    if (bottomStyle === 'cargos' && !cycling) block(leg, bottom, sign * thighR * .9, -.24, 0, .022, .085, .055, ball);
    const knee = limbSegment(leg, calfMat, 0, -.42, 0, .42, calfR);
    if (!skirt && !shorts && bottomStyle !== 'palazzo') block(knee, bottom, 0, -.38, 0, calfR * 1.02, .05, calfR * 1.02, rod);
    if (bottomStyle === 'palazzo' && !cycling) block(knee, bottom, 0, -.22, 0, calfR * 1.7, .42, calfR * 1.7, flare);
    addShoe(knee, shoeMat, girl);
    legs.push({ leg, knee });

    const armX = sign * shoulderW;
    const armR = girl ? .040 : .052;
    const foreR = girl ? .032 : .041;
    const arm = limbSegment(spine, longSleeve ? sleeve : face, armX, .392, 0, .25, armR);
    const forearm = limbSegment(arm, longSleeve ? sleeve : face, 0, -.24, 0, .22, foreR);
    if (longSleeve) block(forearm, !girl && outfit === 'jacket' ? top : trim, 0, -.205, 0, foreR * 1.05, .028, foreR * 1.05, rod);
    else {
      // Short sleeve over the shoulder and upper half of the arm.
      block(arm, sleeve, 0, .004, 0, armR * 1.18, armR * 1.1, armR * 1.18, ball);
      block(arm, sleeve, 0, -.065, 0, armR * 1.22, .13, armR * 1.22, flare);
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
  }
  compact(model);
  return { node: model, spine, legs, arms, base, props, lids, blinkSeed: Math.random() * 9 };
}

export function makeStudent(profile) {
  return person('walk', profile);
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
  const sway = Math.sin(beat * 1.7 + phase) * .026;
  actor.spine.rotation.set(0, sway * .65, moving ? Math.cos(phase) * .036 : sway);
  actor.spine.position.y = actor.base + (moving ? 0 : Math.sin(beat * 2.3) * .009);
  actor.node.position.y = moving ? Math.abs(Math.cos(phase)) * .035 : 0;
  for (const [i, { leg, knee }] of actor.legs.entries()) {
    const swing = moving ? Math.sin(phase + i * Math.PI) * Math.min(.67, motion * .38) : 0;
    leg.rotation.set(swing, 0, 0);
    // Negative X rotation bends a downward shin backward at the knee.
    knee.rotation.set(moving ? -Math.max(.04, -swing * .65) : -.035, 0, 0);
    const arm = actor.arms[i];
    arm.rotation.set(-swing * .62, 0, (i ? 1 : -1) * (moving ? .12 : .10));
    // Positive X rotation bends a downward forearm forward at the elbow.
    arm.userData.forearm.rotation.x = moving ? .24 : .14;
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
  if (gesture === 'pair') hand.rotation.z = side * .19;
  if (gesture === 'hug') {
    actor.spine.rotation.x = -.08;
    actor.spine.rotation.z = side * .06;
    for (const [i, arm] of actor.arms.entries()) {
      arm.rotation.set(1.18, 0, (i ? -1 : 1) * .34);
      arm.userData.forearm.rotation.x = .92;
    }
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
  return asset.node;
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
  });
  for (const mat of asset.owned || []) mat.dispose();
}

export class Player {
  constructor(scene, spawn, profile = {}) {
    this.root = new T.Group();
    this.shadow = contactShadow();
    this.profile = normalizeProfile(profile);
    this.profileKey = JSON.stringify(this.profile);
    this.assets = {
      car: makeCar(this.profile),
      cycle: makeCycle(false, this.profile),
      scooter: makeScooter(false, this.profile),
      walk: person('walk', this.profile)
    };
    for (const asset of Object.values(this.assets)) this.root.add(asset.node);
    this.root.add(this.shadow);
    scene.add(this.root);
    this.phase = 0;
    this.stride = 0;
    this.emote = 'none';
    this.emoteBeat = 0;
    this.gesture = null;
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
    for (const asset of Object.values(this.assets)) disposeAsset(asset);
    this.assets = {
      car: makeCar(next),
      cycle: makeCycle(false, next),
      scooter: makeScooter(false, next),
      walk: person('walk', next)
    };
    for (const [id, asset] of Object.entries(this.assets)) {
      asset.node.visible = id === this.mode;
      this.root.add(asset.node);
    }
    applyVehicleColor(this.assets[this.mode], this.color);
  }

  setEmote(emote) {
    this.emote = emote || 'none';
    this.emoteBeat = 0;
  }

  setMode(mode, color) {
    this.mode = mode;
    this.speed = this.steer = this.slip = this.roll = 0;
    if (mode !== 'walk') {
      this.elevation = 0;
      if (['tea', 'coffee', 'snack', 'sit', 'wave', 'dance', 'cheer', 'hug', 'highfive'].includes(this.emote)) this.emote = 'none';
    }
    this.color = color;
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
    this.speed = this.steer = this.slip = this.roll = 0;
    this.stride = 0;
    this.sync(0, 0, false);
  }

  update(dt, input, campus) {
    const config = modes[this.mode];
    const motion = Number(!!input.forward) - Number(!!input.back);
    const steer = Number(!!input.right) - Number(!!input.left);
    const onFoot = this.mode === 'walk';
    const intent = onFoot ? Math.min(1, Math.hypot(motion, steer)) : motion;
    const surface = campus.surface(this.x, this.z).name;
    const size = Math.abs(this.speed);
    const hard = this.mode === 'car' || this.mode === 'scooter';
    // Sand, grass and dirt tracks no longer cap speed; only motor vehicles on narrow footpaths are held back.
    const traction = onFoot ? 1 : surface === 'PATH' && hard ? .40 : 1;
    const max = (input.boost ? config.boost : config.speed) * traction;
    const directionChange = !onFoot && intent * this.speed < -.34;
    const target = input.brake || directionChange ? 0 : intent > 0 ? max : intent < 0 ? -config.reverse : 0;
    const power = Math.max(.24, 1 - size / Math.max(max, .1) * .70);
    const rate = input.brake || directionChange ? config.brake :
      intent ? Math.abs(target) < size ? config.drag + 2 : config.accel * (onFoot ? 1 : power) : config.drag;
    this.speed += clamp(target - this.speed, -rate * dt, rate * dt);

    if (onFoot) {
      if (intent) this.walkDirection = (input.walkHeading ?? this.yaw) + Math.atan2(steer, motion);
      this.yaw += turnTo(this.yaw, this.walkDirection) * (1 - Math.exp(-dt * 13));
    } else {
      this.steer += (steer - this.steer) * (1 - Math.exp(-dt * (this.mode === 'car' ? 8.2 : 11)));
      const grip = config.grip * (surface === 'DESERT' ? .86 : 1);
      const speedSteerDrop = this.mode === 'car' ? .014 : .017;
      const angle = this.steer * config.steering / (1 + size * size * speedSteerDrop);
      const rotation = clamp(this.speed / config.base * Math.tan(angle), -1.72, 1.72);
      this.yaw += rotation * dt * (input.brake && this.mode === 'car' ? 1.13 : 1);
      const lateral = -rotation * size * (input.brake && this.mode === 'car' ? .10 : .035);
      this.slip += (lateral - this.slip) * (1 - Math.exp(-dt * grip));
    }

    const direction = onFoot ? this.walkDirection : this.yaw;
    const sine = Math.sin(direction), cosine = Math.cos(direction);
    const dx = (sine * this.speed + cosine * this.slip) * dt;
    const dz = (-cosine * this.speed + sine * this.slip) * dt;
    const canMove = (x, z) => {
      const nextY = onFoot && campus.elevation ? campus.elevation(x, z, this.elevation) : 0;
      if (!campus.inside(x, z) || campus.blocked(x, z, config.radius, nextY) || this.obstacleAt?.(x, z, config.radius)) return false;
      if (this.mode !== 'car') return true;
      for (const sign of [-1, 1]) {
        const offset = sign * 1.17;
        const tx = x + sine * offset, tz = z - cosine * offset;
        if (campus.blocked(tx, tz, .84, 0) || this.obstacleAt?.(tx, tz, .84)) return false;
      }
      return true;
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
      }
      if (!onFoot && moved < Math.hypot(dx, dz) * .85) this.speed *= .9;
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
    this.sync(onFoot ? steer : this.steer, moved, input.brake || directionChange);
  }

  sync(steer, moved, braking) {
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
    if (this.mode === 'car') asset.body.rotation.z = steer * Math.min(.045, Math.abs(this.speed) * .0035);
    if (this.mode === 'cycle') {
      const lean = steer * Math.min(.20, Math.abs(this.speed) * .025);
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
      const lean = steer * Math.min(.22, Math.abs(this.speed) * .023);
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
      animateStudent(asset, this.stride, moved ? Math.abs(this.speed) : 0, pose, this.emoteBeat);
    }
  }

  followPose(pose, dt) {
    if (pose.profile) this.setProfile(pose.profile);
    const oldX = this.x, oldZ = this.z;
    if (pose.mode !== this.mode || pose.color !== this.color) this.setMode(pose.mode, pose.color);
    this.emote = pose.emote || 'none';
    this.emoteBeat += dt;
    const travel = Math.hypot(pose.x - oldX, pose.z - oldZ);
    const alpha = travel > 50 || this.gesture ? 1 : 1 - Math.exp(-dt * 13);
    this.x += (pose.x - oldX) * alpha;
    this.z += (pose.z - oldZ) * alpha;
    this.elevation += ((pose.y || 0) - this.elevation) * alpha;
    this.yaw += turnTo(this.yaw, pose.yaw) * alpha;
    this.speed = pose.speed;
    if (travel < 50) {
      this.phase += travel * alpha * Math.sign(this.speed);
      if (this.mode === 'walk' && travel * alpha > .008) this.stride += dt * (4.2 + Math.abs(this.speed) * 1.15);
    }
    if (!this.gesture) this.roll = 0;
    this.sync(0, travel * alpha > .008, null);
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