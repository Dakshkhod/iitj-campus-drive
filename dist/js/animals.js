// Campus wildlife: chinkara and blackbuck herds in the open scrub, desert hares, hostel cats, peafowl
// on the lawns and birds wheeling overhead. Animals wander, graze and rest, and bolt from players.
import { pointInPolygon, project } from './geo.js';

const T = globalThis.THREE;
const UP = new T.Vector3(0, 1, 0);

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// --- tiny geometry kit: coloured parts merged into one mesh ---------------------------------------
function ellipsoid(color, x, y, z, sx, sy, sz, rx = 0) {
  const geometry = new T.SphereGeometry(1, 14, 10).scale(sx, sy, sz);
  if (rx) geometry.rotateX(rx);
  return { geometry: geometry.translate(x, y, z), color };
}
function limb(color, from, to, r0, r1 = r0 * .7) {
  const a = new T.Vector3(...from), b = new T.Vector3(...to);
  const length = a.distanceTo(b);
  const geometry = new T.CylinderGeometry(r1, r0, length, 8);
  geometry.translate(0, length / 2, 0);
  geometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  return { geometry: geometry.translate(...from), color };
}
function cone(color, from, to, r) { return limb(color, from, to, r, .002); }
function merge(parts) {
  // Unindexed, coloured per part, written straight into arrays sized up front.
  let total = 0;
  for (const { geometry } of parts) total += geometry.index ? geometry.index.count : geometry.attributes.position.count;
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), color = new Float32Array(total * 3);
  const tint = new T.Color();
  let o = 0;
  for (const part of parts) {
    const index = part.geometry.index?.array, p = part.geometry.attributes.position.array, n = part.geometry.attributes.normal.array;
    const count = index ? index.length : part.geometry.attributes.position.count;
    tint.set(part.color);
    for (let k = 0; k < count; k++, o += 3) {
      const at = (index ? index[k] : k) * 3;
      position[o] = p[at]; position[o + 1] = p[at + 1]; position[o + 2] = p[at + 2];
      normal[o] = n[at]; normal[o + 1] = n[at + 1]; normal[o + 2] = n[at + 2];
      color[o] = tint.r; color[o + 1] = tint.g; color[o + 2] = tint.b;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new T.BufferAttribute(color, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

const furMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
const sheenMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .15, side: T.DoubleSide });

function mesh(parts, material = furMaterial, shadow = true) {
  const object = new T.Mesh(merge(parts), material);
  object.castShadow = shadow;
  return object;
}

// A leg hanging from its hip pivot: thigh, shin and hoof/paw. Returns a pivot group.
function leg(parent, x, y, z, length, thick, color, foot) {
  const pivot = new T.Group();
  pivot.position.set(x, y, z);
  pivot.add(mesh([
    ellipsoid(color, 0, -length * .16, 0, thick * 1.55, length * .22, thick * 1.9),
    limb(color, [0, 0, 0], [0, -length * .5, .01], thick, thick * .62),
    limb(color, [0, -length * .5, .01], [0, -length + .03, -.01], thick * .55, thick * .42),
    ellipsoid(foot, 0, -length + .025, -.012, thick * .55, .03, thick * .75)
  ], furMaterial, false));
  parent.add(pivot);
  return pivot;
}

// --- species builders (models face -Z, like the player) -------------------------------------------
function makeDeer(rng, blackbuck) {
  const coat = blackbuck ? 0x3a2a20 : 0xb98a58, belly = 0xf2ece0, dark = 0x2a211b;
  const node = new T.Group();
  // Barrel, shoulder and haunch masses overlap into one smooth body; white belly and rump patch below.
  const body = mesh([
    ellipsoid(coat, 0, .70, .02, .155, .17, .36),
    ellipsoid(coat, 0, .72, -.22, .145, .175, .17),
    ellipsoid(coat, 0, .72, .24, .155, .18, .19),
    ellipsoid(coat, 0, .80, -.30, .085, .10, .10),
    ellipsoid(belly, 0, .62, .02, .13, .1, .3),
    ellipsoid(blackbuck ? belly : 0x8c6440, 0, .76, .42, .045, .07, .035),
    ellipsoid(belly, 0, .70, .40, .09, .09, .04),
    !blackbuck && ellipsoid(0x7a5532, 0, .67, .02, .158, .022, .32)
  ].filter(Boolean));
  node.add(body);
  const head = new T.Group();
  head.position.set(0, .82, -.32);
  const horn = 0x1d1714;
  const horns = blackbuck
    ? [-1, 1].flatMap(s => [limb(horn, [s * .03, .36, -.24], [s * .06, .5, -.18], .018, .014), limb(horn, [s * .06, .5, -.18], [s * .03, .64, -.13], .014, .01), limb(horn, [s * .03, .64, -.13], [s * .07, .76, -.1], .01, .004)])
    : [-1, 1].map(s => cone(horn, [s * .025, .36, -.25], [s * .04, .55, -.19], .014));
  head.add(mesh([
    ellipsoid(coat, 0, 0, 0, .085, .09, .09),
    limb(coat, [0, 0, 0], [0, .25, -.14], .07, .05),
    ellipsoid(coat, 0, .25, -.14, .055, .06, .06),
    ellipsoid(coat, 0, .3, -.24, .062, .07, .12, -.35),
    ellipsoid(blackbuck ? belly : 0xd7b98e, 0, .27, -.34, .04, .042, .05),
    ellipsoid(dark, 0, .28, -.38, .018, .015, .012),
    ellipsoid(blackbuck ? belly : 0xf1e6d0, 0, .33, -.3, .05, .02, .07, -.35),
    ...[-1, 1].flatMap(s => [
      ellipsoid(coat, s * .07, .4, -.2, .022, .06, .035, -.4),
      ellipsoid(dark, s * .052, .33, -.29, .012, .012, .01)
    ]),
    ...horns
  ]));
  node.add(head);
  const legs = [[-.075, -.24], [.075, -.24], [-.08, .26], [.08, .26]].map(([x, z]) => leg(node, x, .67, z, .67, .036, coat, dark));
  return { node, body, head, legs, kind: 'deer', headY: .82 };
}

function makeHare(rng) {
  const fur = [0x9a8466, 0x8d7b62, 0xa48c6b][Math.floor(rng() * 3)];
  const node = new T.Group();
  const body = mesh([
    ellipsoid(fur, 0, .17, .02, .1, .11, .17),
    ellipsoid(fur, 0, .15, .1, .11, .1, .1),
    ellipsoid(0xe8e0d0, 0, .12, -.02, .07, .06, .12),
    ellipsoid(fur, 0, .26, -.15, .065, .065, .08),
    ellipsoid(0x1b1612, .038, .28, -.19, .012, .014, .012),
    ellipsoid(0x1b1612, -.038, .28, -.19, .012, .014, .012),
    ellipsoid(0xf4f0e8, 0, .2, .2, .035, .035, .03),
    ...[-1, 1].flatMap(s => [
      ellipsoid(fur, s * .03, .38, -.11, .02, .11, .035, .35),
      ellipsoid(0x2a211b, s * .03, .47, -.08, .018, .025, .03, .35),
      ellipsoid(fur, s * .06, .05, .12, .03, .04, .1),
      ellipsoid(fur, s * .045, .05, -.1, .02, .05, .025)
    ])
  ]);
  node.add(body);
  return { node, body, legs: [], kind: 'hare' };
}

const CAT_COATS = [
  [0xd88a3c, 0xf2d2a8], [0x262422, 0x3a3633], [0xeae6dd, 0xffffff], [0x8b8c8e, 0xd8d8d6], [0x6d5240, 0xc9b49a]
];
function makeCat(rng) {
  const [coat, light] = CAT_COATS[Math.floor(rng() * CAT_COATS.length)];
  const node = new T.Group();
  const body = mesh([
    ellipsoid(coat, 0, .25, .02, .075, .08, .19),
    ellipsoid(light, 0, .22, -.02, .06, .05, .14),
    ellipsoid(coat, 0, .33, -.22, .07, .065, .07),
    ellipsoid(light, 0, .31, -.28, .035, .028, .025),
    ellipsoid(0x3a2a26, 0, .315, -.296, .009, .007, .005),
    ...[-1, 1].flatMap(s => [
      cone(coat, [s * .038, .37, -.215], [s * .05, .43, -.21], .022),
      ellipsoid(0x9fc23a, s * .028, .345, -.282, .012, .011, .006),
      ellipsoid(0x111111, s * .028, .345, -.287, .004, .009, .003)
    ])
  ]);
  node.add(body);
  const tail = new T.Group();
  tail.position.set(0, .29, .19);
  tail.add(mesh([limb(coat, [0, 0, 0], [0, .1, .1], .02, .017), limb(coat, [0, .1, .1], [0, .26, .12], .017, .012)], furMaterial, false));
  node.add(tail);
  const legs = [[-.045, -.13], [.045, -.13], [-.045, .15], [.045, .15]].map(([x, z]) => leg(node, x, .22, z, .22, .026, coat, light));
  return { node, body, tail, legs, kind: 'cat' };
}

function makePeafowl(rng) {
  const node = new T.Group();
  const blue = 0x1d55b0, green = 0x2f7a4a, bronze = 0x6d6a2c;
  const body = mesh([
    ellipsoid(blue, 0, .5, 0, .11, .13, .2),
    ellipsoid(0x6b5a3a, 0, .48, .1, .1, .1, .14),
    limb(blue, [0, .58, -.12], [0, .82, -.2], .045, .03),
    ellipsoid(blue, 0, .86, -.22, .04, .045, .055),
    ellipsoid(0xf0f0f0, 0, .87, -.255, .03, .012, .02),
    cone(0xd9c48a, [0, .86, -.26], [0, .845, -.31], .012),
    ...[-.012, 0, .012].map(x => cone(blue, [x, .9, -.21], [x * 2, .98, -.2], .006)),
    // Folded train trailing behind.
    ellipsoid(green, 0, .42, .45, .1, .05, .42),
    ellipsoid(bronze, 0, .41, .72, .08, .035, .2)
  ], sheenMaterial);
  node.add(body);
  // Display fan: a half-disc of feathers ringed with eye-spots, shown while displaying.
  const fanGeometry = new T.RingGeometry(.12, 1.1, 72, 18, 0, Math.PI);
  const colors = [];
  const position = fanGeometry.attributes.position;
  const feathers = 22;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const r = Math.hypot(x, y) / 1.1, angle = Math.atan2(y, x) / Math.PI;
    // Each feather is a spoke; its eye-spot sits near the rim: navy pupil, teal ring, bronze halo.
    const across = Math.abs(((angle * feathers) % 1) - .5) * 2;
    const eye = Math.hypot((r - .84) * 3.2, across * .9);
    const c = new T.Color(eye < .22 ? 0x0b2a6e : eye < .36 ? 0x1fa3a0 : eye < .48 ? 0xc9a43c
      : r < .3 ? 0x6d6a2c : across > .82 ? 0x55702e : 0x2f8a4a);
    if (r > .97) c.set(0x6d6a2c);
    colors.push(c.r, c.g, c.b);
  }
  fanGeometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const fan = new T.Mesh(fanGeometry, sheenMaterial);
  fan.position.set(0, .5, .2);
  fan.rotation.x = -.25;
  fan.visible = false;
  node.add(fan);
  const legs = [-.04, .04].map(x => leg(node, x, .4, .02, .4, .015, 0x8a7d6c, 0x8a7d6c));
  return { node, body, fan, legs, kind: 'peafowl' };
}

// --- behaviour ---------------------------------------------------------------------------------------
const KINDS = {
  deer: { walk: 1.1, run: 10.5, flee: 15, fleeRide: 26, radius: .5, roam: 40, gait: 2.6 },
  hare: { walk: .7, run: 7.5, flee: 7, fleeRide: 13, radius: .2, roam: 18, gait: 0 },
  cat: { walk: .6, run: 3.2, flee: 2.4, fleeRide: 6, radius: .2, roam: 10, gait: 7 },
  peafowl: { walk: .5, run: 2.8, flee: 5, fleeRide: 10, radius: .3, roam: 14, gait: 6 }
};

export class Wildlife {
  constructor(scene, campus, seed = 77) {
    this.scene = scene;
    this.campus = campus;
    this.rng = seeded(seed);
    this.animals = [];
    const rng = this.rng;
    const open = (x, z, r = 1) => campus.surface(x, z).name === 'DESERT' && campus.inside(x, z) && !campus.blocked(x, z, r);
    const boundary = campus.boundaries.flatMap(({ rings }) => [rings]);
    const insideCampus = (x, z) => boundary.some(rings => pointInPolygon(x, z, rings));
    const [bx0, bz0, bx1, bz1] = campus.bounds;
    const randomOpen = (clearance, tries = 60) => {
      for (let i = 0; i < tries; i++) {
        const x = bx0 + rng() * (bx1 - bx0), z = bz0 + rng() * (bz1 - bz0);
        if (insideCampus(x, z) && open(x, z, clearance) && open(x + 12, z, 2) && open(x - 12, z, 2) && open(x, z + 12, 2) && open(x, z - 12, 2)) return { x, z };
      }
      return null;
    };
    const near = (x, z, spread, clearance = .5) => {
      for (let i = 0; i < 20; i++) {
        const px = x + (rng() - .5) * spread * 2, pz = z + (rng() - .5) * spread * 2;
        if (open(px, pz, clearance)) return { x: px, z: pz };
      }
      return null;
    };
    // Chinkara and blackbuck herds out in the scrub.
    for (let h = 0; h < 8; h++) {
      const home = randomOpen(6);
      if (!home) continue;
      const blackbuck = h % 3 === 0;
      const size = 3 + Math.floor(rng() * 4);
      for (let i = 0; i < size; i++) {
        const spot = near(home.x, home.z, 9, .6);
        if (spot) this.add(makeDeer(rng, blackbuck && i === 0 ? true : blackbuck && rng() < .5), spot, home);
      }
    }
    for (let i = 0; i < 34; i++) {
      const spot = randomOpen(2);
      if (spot) this.add(makeHare(rng), spot, spot);
    }
    // Cats live around hostels, messes, cafés and tea stalls; peafowl prefer lawns and gardens.
    const catPlaces = campus.places.filter(place => /hostel|mess|canteen|caf|tapri|shamiyana|tea|food|kitchen/i.test(place.name));
    const projectPlace = place => {
      const [x, z] = project([place.lng, place.lat]);
      return { x, z };
    };
    for (let i = 0; i < 26 && catPlaces.length; i++) {
      const place = catPlaces[Math.floor(rng() * catPlaces.length)];
      const point = projectPlace(place);
      const spot = point && near(point.x, point.z, 18, .3);
      if (spot) this.add(makeCat(rng), spot, spot);
    }
    const lawns = [...campus.greens, ...campus.areas.filter(({ props }) => ['park', 'garden'].includes(props.area_type))];
    for (let i = 0; i < 16 && lawns.length; i++) {
      const { rings } = lawns[Math.floor(rng() * lawns.length)];
      const [x, z] = rings[0][Math.floor(rng() * rings[0].length)];
      const spot = near(x, z, 14, .4);
      if (spot) this.add(makePeafowl(rng), spot, spot);
    }
    this.birds = this.makeBirds(rng);
  }

  add(model, spot, home) {
    const animal = {
      ...model, x: spot.x, z: spot.z, yaw: this.rng() * Math.PI * 2, speed: 0, target: null,
      state: 'idle', timer: this.rng() * 4, phase: this.rng() * 9, home, cfg: KINDS[model.kind]
    };
    animal.node.position.set(animal.x, 0, animal.z);
    this.scene.add(animal.node);
    this.animals.push(animal);
  }

  makeBirds(rng) {
    const flocks = [];
    const bodyGeo = merge([ellipsoid(0x2b2522, 0, 0, 0, .06, .05, .2), cone(0x2b2522, [0, 0, .15], [0, 0, .3], .05)]);
    const wingGeo = new T.BufferGeometry();
    wingGeo.setAttribute('position', new T.Float32BufferAttribute([0, 0, -.08, 0, 0, .1, .55, 0, .04], 3));
    wingGeo.computeVertexNormals();
    const wingMaterial = new T.MeshStandardMaterial({ color: 0x3a322c, side: T.DoubleSide, roughness: .9 });
    const total = 5 * 7;
    const bodies = new T.InstancedMesh(bodyGeo, furMaterial, total);
    const wings = [new T.InstancedMesh(wingGeo, wingMaterial, total), new T.InstancedMesh(wingGeo, wingMaterial, total)];
    for (const m of [bodies, ...wings]) { m.frustumCulled = false; this.scene.add(m); }
    const [bx0, bz0, bx1, bz1] = this.campus.bounds;
    for (let f = 0; f < 5; f++) {
      flocks.push({
        cx: bx0 + rng() * (bx1 - bx0), cz: bz0 + rng() * (bz1 - bz0), height: 28 + rng() * 30,
        radius: 40 + rng() * 60, speed: (.12 + rng() * .1) * (rng() < .5 ? -1 : 1), angle: rng() * 6.28,
        birds: Array.from({ length: 7 }, (_, i) => ({ dx: (rng() - .5) * 14, dy: (rng() - .5) * 5, dz: (rng() - .5) * 14, flap: rng() * 6, index: f * 7 + i }))
      });
    }
    return { flocks, bodies, wings, dummy: new T.Object3D() };
  }

  pickTarget(animal) {
    const { cfg } = animal;
    for (let i = 0; i < 8; i++) {
      const angle = this.rng() * Math.PI * 2, reach = cfg.roam * (.3 + this.rng() * .7);
      const x = animal.home.x + Math.cos(angle) * reach, z = animal.home.z + Math.sin(angle) * reach;
      if (this.free(x, z, cfg.radius)) return { x, z };
    }
    return null;
  }

  free(x, z, radius) {
    return this.campus.inside(x, z) && !this.campus.blocked(x, z, radius);
  }

  update(dt, player, time) {
    dt = Math.min(dt, .1);
    const riding = player.mode !== 'walk';
    for (const animal of this.animals) {
      const dx = animal.x - player.x, dz = animal.z - player.z;
      const distance = Math.hypot(dx, dz);
      // Far animals are hidden and paused; that keeps hundreds of creatures cheap.
      animal.node.visible = distance < 320;
      if (distance > 260) continue;
      const { cfg } = animal;
      const scare = riding ? cfg.fleeRide : cfg.flee;
      if (distance < scare && animal.state !== 'flee') {
        animal.state = 'flee';
        animal.timer = 2.5 + this.rng() * 2;
        if (animal.fan) animal.fan.visible = false;
      }
      let wantSpeed = 0, wantYaw = animal.yaw;
      if (animal.state === 'flee') {
        // Run away from the player, veering a little so herds scatter naturally.
        wantYaw = Math.atan2(dx, -dz) + Math.sin(animal.phase * .3) * .5;
        wantSpeed = cfg.run;
        animal.timer -= dt;
        if (animal.timer <= 0 && distance > scare * 1.6) { animal.state = 'idle'; animal.timer = 2 + this.rng() * 4; animal.home = { x: animal.x, z: animal.z }; }
      } else if (animal.state === 'walk' && animal.target) {
        const tx = animal.target.x - animal.x, tz = animal.target.z - animal.z;
        wantYaw = Math.atan2(tx, -tz);
        wantSpeed = cfg.walk;
        if (Math.hypot(tx, tz) < .6) { animal.state = 'idle'; animal.timer = 2 + this.rng() * 6; }
      } else {
        animal.timer -= dt;
        if (animal.timer <= 0) {
          const roll = this.rng();
          if (animal.kind === 'deer' && roll < .45) { animal.state = 'graze'; animal.timer = 3 + this.rng() * 6; }
          else if (animal.kind === 'cat' && roll < .4) { animal.state = 'sit'; animal.timer = 5 + this.rng() * 10; }
          else if (animal.kind === 'peafowl' && roll < .2) { animal.state = 'display'; animal.timer = 4 + this.rng() * 4; animal.fan.visible = true; }
          else {
            animal.target = this.pickTarget(animal);
            animal.state = animal.target ? 'walk' : 'idle';
            animal.timer = 2 + this.rng() * 4;
            if (animal.fan) animal.fan.visible = false;
          }
        }
        if (['graze', 'sit', 'display'].includes(animal.state) && animal.timer <= 0) {
          animal.state = 'idle';
          if (animal.fan) animal.fan.visible = false;
        }
      }
      const turn = Math.atan2(Math.sin(wantYaw - animal.yaw), Math.cos(wantYaw - animal.yaw));
      animal.yaw += turn * (1 - Math.exp(-dt * (animal.state === 'flee' ? 7 : 3)));
      animal.speed += (wantSpeed - animal.speed) * (1 - Math.exp(-dt * (animal.state === 'flee' ? 4 : 2.5)));
      if (animal.speed > .02) {
        const nx = animal.x + Math.sin(animal.yaw) * animal.speed * dt, nz = animal.z - Math.cos(animal.yaw) * animal.speed * dt;
        if (this.free(nx, nz, cfg.radius)) { animal.x = nx; animal.z = nz; }
        else { animal.yaw += Math.PI * (.6 + this.rng() * .5); animal.target = null; if (animal.state === 'walk') animal.state = 'idle'; }
      }
      animal.phase += dt * (animal.kind === 'hare' ? animal.speed * 2.2 + .001 : animal.speed * (cfg.gait || 3) + .001);
      this.pose(animal, time);
    }
    this.flyBirds(dt, player);
  }

  pose(animal, time) {
    const { node, body, legs, speed, phase, kind, state } = animal;
    node.position.set(animal.x, 0, animal.z);
    node.rotation.y = -animal.yaw;
    const moving = speed > .08;
    if (kind === 'hare') {
      // Bounding hops while moving; ears and nose twitch at rest.
      const hop = moving ? Math.abs(Math.sin(phase * Math.PI)) : 0;
      body.position.y = hop * Math.min(.3, speed * .05);
      body.rotation.x = moving ? Math.cos(phase * Math.PI) * .25 : Math.sin(time * 9) * .01;
      return;
    }
    const running = speed > animal.cfg.walk * 2;
    const swing = moving ? Math.min(running ? .9 : .45, .2 + speed * .12) : 0;
    legs.forEach((pivot, i) => {
      // Walk: diagonal pairs. Run: bounding gallop with front and hind pairs together.
      const offset = running ? (i < 2 ? 0 : Math.PI) + (i % 2) * .4 : [0, Math.PI, Math.PI, 0][i] ?? (i * Math.PI);
      pivot.rotation.x = Math.sin(phase * 2.2 + offset) * swing;
    });
    body.position.y = moving ? Math.abs(Math.sin(phase * 2.2)) * (running ? .06 : .015) : Math.sin(time * 1.6 + phase) * .004;
    body.rotation.x = running ? Math.sin(phase * 2.2) * .06 : 0;
    if (animal.head) {
      // Grazing swings the neck down past horizontal so the muzzle reaches the ground.
      const target = state === 'graze' ? -1.95 : running ? -.3 : Math.sin(time * .7 + phase) * .1;
      animal.head.rotation.x += (target - animal.head.rotation.x) * .08;
      animal.head.rotation.y = state === 'idle' ? Math.sin(time * .5 + phase) * .4 : 0;
      animal.head.position.y = animal.headY + body.position.y;
    }
    if (kind === 'cat') {
      const sitting = state === 'sit';
      body.rotation.x += ((sitting ? -.38 : 0) - body.rotation.x) * .1;
      body.position.y = sitting ? -.04 : body.position.y;
      if (sitting) { legs[2].rotation.x = 1.2; legs[3].rotation.x = 1.2; }
      animal.tail.rotation.x = Math.sin(time * 2.1 + phase) * .35;
      animal.tail.rotation.z = Math.sin(time * 1.3 + phase) * .5;
      animal.tail.position.y = .29 + body.position.y;
    }
    if (kind === 'peafowl' && animal.fan.visible) {
      animal.fan.rotation.y = Math.sin(time * 3) * .05;
      animal.fan.scale.setScalar(1 + Math.sin(time * 14) * .01);
    }
  }

  flyBirds(dt, player) {
    const { flocks, bodies, wings, dummy } = this.birds;
    for (const flock of flocks) {
      flock.angle += flock.speed * dt;
      // Flocks drift slowly toward the player so the sky is rarely empty.
      flock.cx += (player.x - flock.cx) * dt * .004;
      flock.cz += (player.z - flock.cz) * dt * .004;
      // Face along the circle: velocity is the tangent (-sin, cos) times the direction of travel.
      const sign = Math.sign(flock.speed);
      const yaw = Math.atan2(Math.sin(flock.angle) * sign, -Math.cos(flock.angle) * sign);
      for (const bird of flock.birds) {
        bird.flap += dt * (7 + (bird.index % 3));
        const glide = Math.sin(bird.flap * .2) > .3;
        const beat = glide ? .12 : Math.sin(bird.flap) * .75;
        const x = flock.cx + Math.cos(flock.angle) * flock.radius + bird.dx;
        const z = flock.cz + Math.sin(flock.angle) * flock.radius + bird.dz;
        const y = flock.height + bird.dy + Math.sin(bird.flap * .3) * .6;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1.4);
        dummy.updateMatrix();
        bodies.setMatrixAt(bird.index, dummy.matrix);
        for (const [side, wing] of wings.entries()) {
          dummy.rotation.set(0, yaw, (side ? 1 : -1) * beat);
          dummy.scale.set(side ? -1.4 : 1.4, 1.4, 1.4);
          dummy.updateMatrix();
          wing.setMatrixAt(bird.index, dummy.matrix);
        }
      }
    }
    bodies.instanceMatrix.needsUpdate = true;
    for (const wing of wings) wing.instanceMatrix.needsUpdate = true;
  }
}
