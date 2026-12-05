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
const ball = new T.SphereGeometry(1, 12, 10);
const rod = new T.CylinderGeometry(1, 1, 1, 10);
const taper = new T.CylinderGeometry(1, .80, 1, 12);
const flare = new T.CylinderGeometry(.82, 1, 1, 12);
const ring = new T.TorusGeometry(1, .28, 8, 16);
const sharedGeos = [box, ball, rod, taper, flare, ring];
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

function limbSegment(parent, mat, x, y, z, length, radius, geo = taper) {
  const joint = new T.Group();
  joint.position.set(x, y, z);
  block(joint, mat, 0, 0, 0, radius, radius * .92, radius, ball);
  block(joint, mat, 0, -length / 2, 0, radius, length, radius, geo);
  parent.add(joint);
  return joint;
}

function addFaceAndHair(spine, face, hair, profile, cycling, seated) {
  const headY = .638;
  const headZ = -.012;
  const girl = profile.gender === 'girl';
  const head = block(spine, face, 0, headY, headZ, girl ? .088 : .096, girl ? .106 : .112, girl ? .094 : .100, ball);
  head.name = 'head';
  // Sculpted chin/jaw: sleeker heart-shape on girl, stronger square jaw on boy.
  block(spine, face, 0, headY - .062, headZ - .014, girl ? .054 : .074, .048, girl ? .060 : .074, girl ? taper : rod);
  const blushColor = new T.Color(face.color.getHex()).lerp(new T.Color(0xd96868), girl ? .26 : .08).getHex();
  const lipColor = new T.Color(face.color.getHex()).lerp(new T.Color(girl ? 0xb54454 : 0x8d5244), .48).getHex();
  for (const sign of [-1, 1]) {
    block(spine, face, sign * (girl ? .089 : .097), headY - .005, headZ + .008, .016, .032, .022, ball);
    block(spine, eyeWhite, sign * (girl ? .033 : .036), headY + .012, headZ - (girl ? .084 : .091), girl ? .020 : .018, girl ? .013 : .010, .012, ball);
    block(spine, irisMat, sign * (girl ? .033 : .036), headY + .012, headZ - (girl ? .091 : .098), .010, .010, .009, ball);
    if (girl) {
      block(spine, black, sign * .033, headY + .021, headZ - .089, .022, .004, .008);
      block(spine, clothing(blushColor, skin, .72), sign * .052, headY - .014, headZ - .074, .020, .011, .012, ball);
    }
    const brow = block(spine, hair, sign * (girl ? .033 : .036), headY + .034, headZ - (girl ? .086 : .093), .030, .006, .010);
    brow.rotation.z = sign * (girl ? -.13 : -.03);
  }
  block(spine, face, 0, headY - .006, headZ - (girl ? .096 : .104), girl ? .012 : .015, .025, .018, ball);
  block(spine, clothing(lipColor, skin, .62), 0, headY - .042, headZ - (girl ? .085 : .092), girl ? .030 : .036, girl ? .011 : .008, .010, ball);

  if (profile.eyewear === 'shades' || profile.eyewear === 'glasses') {
    const frameMat = black;
    const lensMat = profile.eyewear === 'shades' ? shadeLens : glass;
    const fz = headZ - (girl ? .093 : .101);
    for (const sign of [-1, 1]) {
      block(spine, frameMat, sign * .036, headY + .013, fz, .036, .023, .008);
      block(spine, lensMat, sign * .036, headY + .013, fz - .003, .030, .017, .006);
      bar(spine, frameMat, [sign * .066, headY + .014, fz + .005], [sign * .090, headY + .014, headZ - .002], .004);
    }
    block(spine, frameMat, 0, headY + .016, fz - .001, .022, .005, .006);
  }

  // Hair stays visible beneath helmets when cycling or scootering.
  const hw = girl ? .098 : .104;
  block(spine, hair, 0, headY + .055, headZ + .010, hw, .062, .106, ball);
  block(spine, hair, 0, headY + .004, headZ + .052, hw * .92, .086, .064, ball);
  const style = profile.hairStyle;
  if (style === 'fade') {
    block(spine, hair, 0, headY + .078, headZ - .015, .082, .036, .082, ball);
  } else if (style === 'quiff') {
    const crest = block(spine, hair, 0, headY + .094, headZ - .038, .072, .046, .076, ball);
    crest.rotation.x = .30;
  } else if (style === 'parted') {
    for (const sign of [-1, 1]) {
      const bang = block(spine, hair, sign * .044, headY + .062, headZ - .062, .052, .034, .052, ball);
      bang.rotation.z = -sign * .35;
    }
  } else if (style === 'curly') {
    for (const [cx, cy, cz, r] of [[0, .09, -.03, .046], [-.055, .07, -.02, .038], [.055, .07, -.02, .038],
      [-.07, .03, .03, .034], [.07, .03, .03, .034], [0, .09, .04, .048]]) {
      block(spine, hair, cx, headY + cy, headZ + cz, r, r, r, ball);
    }
  } else if (style === 'ponytail') {
    for (const sign of [-1, 1]) {
      const wisp = block(spine, hair, sign * .076, headY + .005, headZ - .044, .016, .076, .022, ball);
      wisp.rotation.z = sign * .14;
    }
    block(spine, clothing(profile.top, shirt), 0, headY + .046, headZ + .108, .030, .024, .024, ball);
    const tail = block(spine, hair, 0, headY - .065, headZ + .132, .054, .215, .050, flare);
    tail.rotation.x = .26;
  } else if (style === 'bun') {
    block(spine, hair, 0, headY + .108, headZ + .078, .056, .050, .054, ball);
    block(spine, clothing(profile.top, shirt), 0, headY + .082, headZ + .072, .058, .016, .058, rod);
    for (const sign of [-1, 1]) block(spine, hair, sign * .074, headY - .010, headZ - .044, .016, .084, .022, ball);
  } else if (style === 'waves') {
    for (const sign of [-1, 1]) {
      const bang = block(spine, hair, sign * .058, headY + .022, headZ - .056, .030, .084, .032, ball);
      bang.rotation.z = -sign * .18;
      const lock = block(spine, hair, sign * .082, headY - .072, headZ + .020, .034, .22, .050, flare);
      lock.rotation.z = sign * .11;
    }
    block(spine, hair, 0, headY - .075, headZ + .082, .100, .24, .048, flare);
    block(spine, hair, 0, headY - .175, headZ + .095, .086, .12, .042, taper);
  } else if (style === 'braids') {
    for (const sign of [-1, 1]) {
      for (let b = 0; b < 3; b++) {
        block(spine, hair, sign * (.076 + b * .006), headY - (.035 + b * .062), headZ - .015 - b * .014, .025, .040, .025, ball);
      }
      block(spine, clothing(profile.top, shirt), sign * .090, headY - .190, headZ - .046, .020, .016, .020, ball);
    }
  }

  if (cycling || seated) {
    const shell = clothing(seated ? 0x263039 : 0xe9eef2, black, .28, .22);
    const accent = clothing(profile.top, gold, .35, .18);
    block(spine, shell, 0, headY + .064, headZ + .004, .118, .072, .124, ball);
    block(spine, accent, 0, headY + .092, headZ + .002, .038, .048, .122, ball);
    if (seated) {
      const visor = block(spine, shadeLens, 0, headY + .022, headZ - .092, .104, .040, .054, rod);
      visor.rotation.x = Math.PI / 2;
    }
  }
}

function person(pose = 'walk', rawProfile = {}) {
  const profile = normalizeProfile(rawProfile);
  const girl = profile.gender === 'girl';
  const model = new T.Group();
  const cycling = pose === 'cycle';
  const seated = pose === 'scooter' || pose === 'car';
  const base = cycling ? 1.10 : pose === 'scooter' ? .91 : pose === 'car' ? .58 : .90;
  const top = clothing(profile.top, shirt, .72);
  const bottom = clothing(profile.bottom, pants, .82);
  const shoeMat = clothing(profile.shoes, soleMat, .62);
  const face = clothing(profile.skin, skin, .68);
  const hair = clothing(profile.hairColor, black, .78);
  const innerTee = clothing(0xf4f0e8, soleMat, .78);
  const spine = new T.Group();
  spine.position.y = base;
  if (cycling) spine.rotation.x = -.31;
  model.add(spine);

  const shoulderW = girl ? .146 : .200;
  const hipW = girl ? .142 : .134;
  const outfit = profile.outfit;
  const bottomStyle = profile.bottomStyle;
  const skirt = girl && bottomStyle === 'skirt' && !cycling;
  const shorts = bottomStyle === 'shorts' && !cycling;

  // Pelvis / hips + belt / skirt.
  block(spine, bottom, 0, .022, .008, hipW, .128, girl ? .106 : .096, flare);
  if (skirt) {
    block(spine, bottom, 0, -.055, .008, .170, .24, .138, flare);
    block(spine, bottom, 0, .072, .008, .140, .026, .102, rod);
  } else {
    block(spine, black, 0, .074, .008, hipW * .94, .026, .095, rod);
    block(spine, chrome, 0, .074, -.084, .034, .022, .012);
  }

  // Distinct Girl hourglass silhouette vs Boy athletic V-taper.
  if (girl) {
    const chestH = outfit === 'jacket' ? .26 : .31;
    const chestY = outfit === 'jacket' ? .28 : .255;
    block(spine, innerTee, 0, .205, 0, .106, .27, .080, rod);
    if (outfit === 'jacket') {
      for (const sign of [-1, 1]) {
        block(spine, top, sign * .054, chestY, .006, .062, chestH, .092, taper);
      }
      block(spine, top, 0, chestY, .032, .124, chestH, .062, taper);
      block(spine, top, 0, .33, -.032, .130, .090, .088, ball);
    } else if (outfit === 'hoodie') {
      block(spine, top, 0, .265, .002, .126, .32, .092, flare);
      block(spine, top, 0, .33, -.026, .132, .095, .092, ball);
      block(spine, top, 0, .435, .065, .098, .048, .060, ball);
      for (const sign of [-1, 1]) block(spine, innerTee, sign * .028, .31, -.092, .009, .12, .009);
    } else if (outfit === 'kurti') {
      block(spine, top, 0, .255, .002, .120, .33, .090, taper);
      block(spine, top, 0, .33, -.024, .128, .088, .088, ball);
      if (!skirt) block(spine, top, 0, -.045, .008, .162, .24, .124, flare);
      // Stylish contrasting dupatta drape across left shoulder.
      const scarf = clothing(profile.shoes === 0xf2efe8 ? 0xf3d48c : profile.shoes, gold, .75);
      const drape = block(spine, scarf, -.075, .24, -.018, .048, .36, .105, box);
      drape.rotation.z = -.24;
    } else {
      block(spine, top, 0, .252, .002, .114, .32, .086, taper);
      block(spine, top, 0, .33, -.025, .128, .088, .088, ball);
    }
    block(spine, top, 0, .400, .002, .138, .058, .078, ball);
  } else {
    if (outfit === 'jacket') {
      block(spine, innerTee, 0, .252, -.004, .148, .34, .094, taper);
      for (const sign of [-1, 1]) {
        block(spine, top, sign * .076, .256, .006, .088, .345, .104, taper);
      }
      block(spine, top, 0, .256, .034, .172, .345, .070, taper);
      block(spine, top, 0, .422, -.004, .118, .042, .094, rod);
      block(spine, innerTee, 0, .088, .004, .148, .022, .098, rod);
    } else if (outfit === 'hoodie') {
      block(spine, top, 0, .256, .002, .176, .355, .108, taper);
      block(spine, top, 0, .155, -.086, .160, .108, .036, ball);
      block(spine, top, 0, .448, .070, .112, .054, .066, ball);
      for (const sign of [-1, 1]) block(spine, innerTee, sign * .034, .31, -.102, .010, .14, .010);
    } else if (outfit === 'kurti') {
      block(spine, top, 0, .252, .002, .168, .35, .102, taper);
      block(spine, top, 0, -.015, .008, .162, .17, .110, flare);
      block(spine, top, 0, .432, -.004, .078, .036, .082, rod);
      block(spine, innerTee, 0, .33, -.098, .022, .18, .010);
    } else {
      block(spine, top, 0, .256, 0, .170, .345, .100, taper);
      block(spine, top, 0, .428, -.005, .080, .030, .084, rod);
    }
    block(spine, top, 0, .402, .002, .190, .074, .094, ball);
  }

  block(spine, face, 0, .482, -.010, girl ? .040 : .052, .135, girl ? .042 : .052, rod);
  addFaceAndHair(spine, face, hair, profile, cycling, seated);

  if (profile.backpack !== false && pose !== 'car') {
    const bag = clothing(profile.backpack, black, .75);
    block(spine, bag, 0, .252, .118, girl ? .175 : .205, .23, .068);
    block(spine, bag, 0, .362, .118, .088, .030, .032, ball);
    block(spine, grey, 0, .295, .154, .125, .015, .010);
    for (const x of [-.078, .078]) block(spine, bag, x, .28, -.012, .020, .25, .17);
  }

  const longSleeve = outfit === 'jacket' || outfit === 'hoodie' || outfit === 'kurti';
  const varsitySleeve = !girl && outfit === 'jacket' ? innerTee : top;
  const legs = [], arms = [];
  for (const sign of [-1, 1]) {
    const legX = sign * (girl ? .076 : .094);
    const thighMat = skirt ? face : bottom;
    const calfMat = skirt || shorts ? face : bottom;
    const thighR = girl ? .063 : bottomStyle === 'cargos' ? .082 : .076;
    const calfR = girl ? .045 : bottomStyle === 'cargos' ? .066 : .058;
    const leg = limbSegment(model, thighMat, legX, base + .02, .01, .44, thighR);
    if (skirt) block(leg, bottom, 0, -.07, 0, thighR * 1.08, .14, thighR * 1.08, taper);
    const knee = limbSegment(leg, calfMat, 0, -.42, 0, .42, calfR);
    block(knee, shoeMat, 0, -.425, -.036, girl ? .054 : .064, .042, girl ? .112 : .126, ball);
    block(knee, soleMat, 0, -.454, -.036, girl ? .058 : .068, .018, girl ? .118 : .132);
    legs.push({ leg, knee });

    const armX = sign * shoulderW;
    const armR = girl ? .037 : .055;
    const foreR = girl ? .030 : .043;
    const arm = limbSegment(spine, varsitySleeve, armX, .402, 0, .25, armR);
    const forearm = limbSegment(arm, longSleeve ? varsitySleeve : face, 0, -.24, 0, .22, foreR);
    block(forearm, face, 0, -.235, 0, girl ? .032 : .039, .042, girl ? .030 : .037, ball);
    if (sign < 0) block(forearm, chrome, 0, -.195, 0, foreR * 1.15, .015, foreR * 1.15, rod);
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
  return { node: model, spine, legs, arms, base, props };
}

export function makeStudent(profile) {
  return person('walk', profile);
}

export function animateStudent(actor, phase, motion, gesture = 'idle', beat = 0, side = 1) {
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
    arm.rotation.set(-swing * .62, 0, (i ? 1 : -1) * .09);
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